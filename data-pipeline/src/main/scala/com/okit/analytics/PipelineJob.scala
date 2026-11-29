package com.okit.analytics

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import org.apache.spark.ml.clustering.KMeans
import org.apache.spark.ml.evaluation.ClusteringEvaluator
import org.apache.spark.ml.feature.{StandardScaler, VectorAssembler}
import org.apache.spark.sql._
import org.apache.spark.sql.expressions.Window
import org.apache.spark.sql.functions._
import org.apache.spark.sql.types._
import org.apache.spark.storage.StorageLevel

import java.nio.file.{Files, Path, Paths}
import java.sql.{Connection, DriverManager}
import java.time.{Instant, LocalDate}
import java.util.Properties
import scala.collection.mutable
import scala.math.BigDecimal.RoundingMode
import scala.util.Try

/**
 * Pipeline analytique O-Kit.
 *
 * Étapes :
 *   1. Lecture JSON avec schémas explicites.
 *   2. Bronze : événements bruts en Parquet partitionné par event_date.
 *   3. Silver : nettoyage, déduplication, revenus, Parquet partitionné.
 *   4. Rapport JSON : volumétrie, entonnoir, sessions, top produits.
 *   5. Gold : profils RFM + KMeans, recommandations par co-occurrence.
 *   6. PostgreSQL : staging puis publication transactionnelle.
 *
 * Exemple :
 *   spark-submit --class com.okit.analytics.PipelineJob ...
 */
object PipelineJob {

  // ---------------------------------------------------------------------------
  // Schémas explicites : aucune inférence
  // ---------------------------------------------------------------------------

  private val rawEventSchema = StructType(Seq(
    StructField("event_id", StringType, nullable = true),
    StructField("user_id", StringType, nullable = true),
    StructField("session_id", StringType, nullable = true),
    StructField("product_id", StringType, nullable = true),
    StructField("event_type", StringType, nullable = true),
    StructField("price", DoubleType, nullable = true),
    StructField("ts", StringType, nullable = true)
  ))

  private val productSchema = StructType(Seq(
    StructField("product_id", StringType, nullable = false),
    StructField("title", StringType, nullable = true),
    StructField("category", StringType, nullable = true),
    StructField("price", DoubleType, nullable = true)
  ))

  private val userSchema = StructType(Seq(
    StructField("user_id", StringType, nullable = false),
    StructField("country", StringType, nullable = true),
    StructField("signup_date", StringType, nullable = true)
  ))

  private val validEventTypes = Seq("view", "add_to_cart", "purchase")

  // ---------------------------------------------------------------------------
  // Configuration par arguments et variables d'environnement
  // ---------------------------------------------------------------------------

  private case class Config(
      eventsPath: String = "data/raw/events.json",
      productsPath: String = "data/raw/products.json",
      usersPath: String = "data/raw/users.json",
      outputDir: String = "data",
      jdbcUrl: String = sys.env.getOrElse(
        "OKIT_ANALYTICS_JDBC_URL",
        "jdbc:postgresql://localhost:5432/okit_analytics"
      ),
      dbUser: String = sys.env.getOrElse(
        "OKIT_ANALYTICS_DB_USER",
        sys.env.getOrElse("USER_DB_USERNAME", "okit_user")
      ),
      dbPassword: String = sys.env.getOrElse(
        "OKIT_ANALYTICS_DB_PASSWORD",
        sys.env.getOrElse("USER_DB_PASSWORD", "")
      ),
      topN: Int = 10,
      sessionCap: Int = 50,
      k: Int = 3,
      seed: Long = 42L,
      shufflePartitions: Int = 200
  )

  private object Config {
    def fromArgs(args: Array[String]): Config = {
      val m = Args.parse(args)
      val topN = m.get("top-n").map(_.toInt).getOrElse(10)
      val sessionCap = m.get("session-cap").map(_.toInt).getOrElse(50)
      val k = m.get("k").map(_.toInt).getOrElse(3)
      val shufflePartitions = m.get("shuffle-partitions").map(_.toInt).getOrElse(200)
      require(topN > 0, "--top-n doit être > 0")
      require(sessionCap >= 2, "--session-cap doit être >= 2")
      require(k >= 2, "--k doit être >= 2")
      require(shufflePartitions > 0, "--shuffle-partitions doit être > 0")

      Config(
        eventsPath = m.getOrElse("events", "data/raw/events.json"),
        productsPath = m.getOrElse("products", "data/raw/products.json"),
        usersPath = m.getOrElse("users", "data/raw/users.json"),
        outputDir = m.getOrElse("output-dir", "data"),
        jdbcUrl = m.get("jdbc-url").getOrElse(
          sys.env.getOrElse("OKIT_ANALYTICS_JDBC_URL", "jdbc:postgresql://localhost:5432/okit_analytics")
        ),
        dbUser = m.get("db-user").getOrElse(
          sys.env.getOrElse("OKIT_ANALYTICS_DB_USER", sys.env.getOrElse("USER_DB_USERNAME", "okit_user"))
        ),
        dbPassword = m.get("db-password").getOrElse(
          sys.env.getOrElse("OKIT_ANALYTICS_DB_PASSWORD", sys.env.getOrElse("USER_DB_PASSWORD", ""))
        ),
        topN = topN,
        sessionCap = sessionCap,
        k = k,
        seed = m.get("seed").map(_.toLong).getOrElse(42L),
        shufflePartitions = shufflePartitions
      )
    }
  }

  private object Args {
    def parse(args: Array[String]): Map[String, String] = {
      val result = mutable.LinkedHashMap.empty[String, String]
      var i = 0
      while (i < args.length) {
        val arg = args(i)
        if (!arg.startsWith("--")) {
          throw new IllegalArgumentException(s"Argument inattendu: $arg")
        }
        val keyValue = arg.drop(2)
        if (keyValue.isEmpty) {
          throw new IllegalArgumentException("Argument vide après --")
        }
        val equalIndex = keyValue.indexOf('=')
        if (equalIndex >= 0) {
          val key = keyValue.substring(0, equalIndex)
          val value = keyValue.substring(equalIndex + 1)
          if (key.isEmpty || value.isEmpty) {
            throw new IllegalArgumentException(s"Argument invalide: $arg")
          }
          result(key) = value
          i += 1
        } else {
          if (i + 1 >= args.length || args(i + 1).startsWith("--")) {
            throw new IllegalArgumentException(s"Valeur manquante pour $arg")
          }
          result(keyValue) = args(i + 1)
          i += 2
        }
      }
      result.toMap
    }
  }

  // ---------------------------------------------------------------------------
  // Entrée principale
  // ---------------------------------------------------------------------------

  def main(args: Array[String]): Unit = {
    if (args.contains("--help") || args.contains("-h")) {
      printUsage()
      return
    }
    try {
      val config = Config.fromArgs(args)
      val spark = createSpark(config)
      try {
        run(spark, config)
      } finally {
        spark.stop()
      }
    } catch {
      case e: IllegalArgumentException =>
        System.err.println(s"[Pipeline] ERREUR: ${e.getMessage}")
        printUsage()
        sys.exit(1)
      case e: Throwable =>
        e.printStackTrace()
        sys.exit(1)
    }
  }

  private def createSpark(config: Config): SparkSession = {
    val builder = SparkSession.builder().appName("okit-data-pipeline")
    sys.env.get("SPARK_MASTER").foreach(builder.master)

    val spark = builder
      .config("spark.sql.adaptive.enabled", "true")
      .config("spark.sql.adaptive.skewJoin.enabled", "true")
      .config("spark.sql.adaptive.coalescePartitions.enabled", "true")
      .config("spark.sql.adaptive.localShuffleReader.enabled", "true")
      .config("spark.sql.session.timeZone", "UTC")
      .config("spark.sql.sources.partitionColumnTypeInference.enabled", "false")
      .config("spark.sql.shuffle.partitions", config.shufflePartitions.toString)
      .config("spark.sql.parquet.compression.codec", "snappy")
      .config("spark.serializer", "org.apache.spark.serializer.KryoSerializer")
      .getOrCreate()

    spark.sparkContext.setLogLevel("WARN")
    spark
  }

  private def run(spark: SparkSession, config: Config): Unit = {
    val outputDir = Paths.get(config.outputDir)
    Files.createDirectories(outputDir)

    println(s"[Pipeline] Lecture des événements: ${config.eventsPath}")
    val rawEvents = spark.read.schema(rawEventSchema).json(config.eventsPath)
    val products = spark.read.schema(productSchema).json(config.productsPath).cache()
    val users = spark.read.schema(userSchema).json(config.usersPath).cache()

    val bronzePath = outputDir.resolve("bronze/events").toString
    writeBronze(rawEvents, bronzePath)
    println(s"[Pipeline] Bronze écrit dans $bronzePath")

    val cleaned = cleanEvents(rawEvents).persist(StorageLevel.MEMORY_AND_DISK)
    val silverPath = outputDir.resolve("silver/events").toString
    cleaned.write.mode("overwrite").partitionBy("event_date").parquet(silverPath)
    println(s"[Pipeline] Silver écrit dans $silverPath")

    val metrics = cleaningMetrics(rawEvents, cleaned)
    println(s"[Pipeline] Nettoyage: ${metrics.cleanedEvents} événements valides, " +
      s"${metrics.duplicatesRemoved} doublons supprimés")

    val maxDateRow = cleaned.agg(max("event_date").as("max_date")).first()
    val maxDate = maxDateRow.getAs[java.sql.Date]("max_date")
    if (maxDate == null) {
      throw new IllegalStateException("Aucun événement valide après nettoyage")
    }
    val referenceDate = maxDate.toLocalDate

    val report = buildAnalyticsReport(cleaned, products, metrics, referenceDate)
    val reportPath = outputDir.resolve("gold/analytics/report.json")
    writeReport(report, reportPath)
    println(s"[Pipeline] Rapport JSON écrit dans $reportPath")

    val (profiles, silhouette) = profileUsers(cleaned, users, config.k, config.seed, referenceDate)
    profiles.persist(StorageLevel.MEMORY_AND_DISK)
    val profileCount = profiles.count()
    val silhouetteText = silhouette
      .map(value => java.lang.String.format(java.util.Locale.ROOT, "%.4f", java.lang.Double.valueOf(value)))
      .getOrElse("n/a")
    println(s"[Pipeline] Profils: $profileCount utilisateurs, silhouette=$silhouetteText")
    profiles.write.mode("overwrite")
      .parquet(outputDir.resolve("gold/user_profiles").toString)

    val reco = computeRecommendations(cleaned, profiles, config.topN, config.sessionCap)
    reco.similarities.persist(StorageLevel.MEMORY_AND_DISK)
    reco.topProducts.persist(StorageLevel.MEMORY_AND_DISK)
    val similarityCount = reco.similarities.count()
    val topProductCount = reco.topProducts.count()
    println(s"[Pipeline] Recommandations: $similarityCount similarités, " +
      s"$topProductCount produits populaires")

    reco.similarities.write.mode("overwrite")
      .parquet(outputDir.resolve("gold/item_similarities").toString)
    reco.topProducts.write.mode("overwrite")
      .parquet(outputDir.resolve("gold/segment_top_products").toString)

    writePostgres(profiles, reco.similarities, reco.topProducts, config)
    println("[Pipeline] Pipeline terminé avec succès")

    products.unpersist()
    users.unpersist()
    cleaned.unpersist()
    profiles.unpersist()
    reco.similarities.unpersist()
    reco.topProducts.unpersist()
    reco.capped.unpersist()
  }

  // ---------------------------------------------------------------------------
  // Bronze / Silver
  // ---------------------------------------------------------------------------

  private val timestampFormats = Seq(
    "yyyy-MM-dd'T'HH:mm:ss'Z'",
    "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
    "yyyy-MM-dd'T'HH:mm:ssXXX",
    "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
    "yyyy-MM-dd HH:mm:ss",
    "yyyy-MM-dd HH:mm:ss.SSS"
  )

  private def parseTimestamp(column: Column): Column = {
    timestampFormats
      .map(format => to_timestamp(column, format))
      .reduceLeft((left, right) => coalesce(left, right))
  }

  private def writeBronze(rawEvents: DataFrame, path: String): Unit = {
    val bronze = rawEvents
      .withColumn("event_date", to_date(parseTimestamp(col("ts"))))
      .withColumn(
        "event_date",
        coalesce(col("event_date"), lit(java.sql.Date.valueOf("1970-01-01")))
      )
    bronze.write.mode("overwrite").partitionBy("event_date").parquet(path)
  }

  private[analytics] def validEvents(rawEvents: DataFrame): DataFrame = {
    rawEvents
      .filter(col("user_id").isNotNull && trim(col("user_id")) =!= "")
      .filter(col("event_type").isNotNull && trim(col("event_type")) =!= "")
      .filter(col("session_id").isNotNull && trim(col("session_id")) =!= "")
      .filter(col("product_id").isNotNull && trim(col("product_id")) =!= "")
      .filter(col("price").isNull || col("price") >= 0.0)
      .withColumn("ts", parseTimestamp(col("ts")))
      .filter(col("ts").isNotNull)
      .filter(col("event_type").isin(validEventTypes: _*))
      .withColumn("event_date", to_date(col("ts")))
      .withColumn("price", coalesce(col("price"), lit(0.0)))
      .withColumn(
        "revenue",
        when(col("event_type") === "purchase", col("price")).otherwise(lit(0.0))
      )
  }

  private[analytics] def cleanEvents(rawEvents: DataFrame): DataFrame = {
    validEvents(rawEvents)
      .dropDuplicates("user_id", "session_id", "ts", "event_type")
      .select(
        "event_id",
        "user_id",
        "session_id",
        "product_id",
        "event_type",
        "price",
        "revenue",
        "ts",
        "event_date"
      )
  }

  private[analytics] case class CleaningMetrics(
      rawEvents: Long,
      cleanedEvents: Long,
      nullUserId: Long,
      nullEventType: Long,
      negativePrice: Long,
      invalidTimestamp: Long,
      unknownEventType: Long,
      duplicatesRemoved: Long
  )

  private[analytics] def cleaningMetrics(rawEvents: DataFrame, cleaned: DataFrame): CleaningMetrics = {
    val rawCount = rawEvents.count()
    val cleanedCount = cleaned.count()

    val row = rawEvents.agg(
      sum(when(col("user_id").isNull || trim(col("user_id")) === "", 1).otherwise(0)).as("null_user"),
      sum(when(col("event_type").isNull || trim(col("event_type")) === "", 1).otherwise(0)).as("null_type"),
      sum(when(col("price") < 0.0, 1).otherwise(0)).as("negative_price"),
      sum(when(parseTimestamp(col("ts")).isNull, 1).otherwise(0)).as("invalid_ts"),
      sum(
        when(
          col("event_type").isNotNull && !col("event_type").isin(validEventTypes: _*),
          1
        ).otherwise(0)
      ).as("unknown_type")
    ).first()

    val beforeDedup = validEvents(rawEvents).count()

    CleaningMetrics(
      rawEvents = rawCount,
      cleanedEvents = cleanedCount,
      nullUserId = row.getLong(0),
      nullEventType = row.getLong(1),
      negativePrice = row.getLong(2),
      invalidTimestamp = row.getLong(3),
      unknownEventType = row.getLong(4),
      duplicatesRemoved = math.max(0L, beforeDedup - cleanedCount)
    )
  }

  // ---------------------------------------------------------------------------
  // Rapport analytique
  // ---------------------------------------------------------------------------

  private[analytics] def buildAnalyticsReport(
      cleaned: DataFrame,
      products: DataFrame,
      metrics: CleaningMetrics,
      referenceDate: LocalDate
  ): ObjectNode = {
    val volume = cleaned.groupBy("event_type").count().collect()
      .map(row => row.getString(0) -> row.getLong(1))
      .toMap

    val funnelSessions = cleaned.groupBy("event_type")
      .agg(countDistinct("session_id").as("sessions"))
      .collect()
      .map(row => row.getString(0) -> row.getLong(1))
      .toMap

    val durationRow = cleaned.groupBy("session_id")
      .agg(
        min(col("ts").cast("long")).as("start_epoch"),
        max(col("ts").cast("long")).as("end_epoch")
      )
      .agg(
        count(lit(1)).as("sessions"),
        avg(col("end_epoch") - col("start_epoch")).as("avg_duration")
      )
      .first()

    val topRows = cleaned.filter(col("event_type") === "purchase")
      .join(
        broadcast(products.select("product_id", "title", "category").dropDuplicates("product_id")),
        Seq("product_id"),
        "inner"
      )
      .groupBy("category", "product_id", "title")
      .agg(count(lit(1)).as("purchases"), sum("revenue").as("revenue"))
      .withColumn(
        "rank",
        row_number().over(
          Window.partitionBy("category")
            .orderBy(desc("purchases"), desc("revenue"), asc("product_id"))
        )
      )
      .filter(col("rank") <= 3)
      .orderBy(asc("category"), asc("rank"))
      .collect()

    val root = new ObjectMapper().createObjectNode()
    root.put("generated_at", Instant.now().toString)
    root.put("reference_date", referenceDate.toString)

    val volumeNode = root.putObject("volumetry")
    validEventTypes.foreach { eventType =>
      volumeNode.put(eventType, volume.getOrElse(eventType, 0L))
    }

    val funnelNode = root.putObject("funnel")
    val funnelSessionsNode = funnelNode.putObject("sessions")
    validEventTypes.foreach { eventType =>
      funnelSessionsNode.put(eventType, funnelSessions.getOrElse(eventType, 0L))
    }

    val viewSessions = funnelSessions.getOrElse("view", 0L)
    val cartSessions = funnelSessions.getOrElse("add_to_cart", 0L)
    val purchaseSessions = funnelSessions.getOrElse("purchase", 0L)
    val ratesNode = funnelNode.putObject("rates")
    ratesNode.put("view_to_cart", ratio(cartSessions, viewSessions))
    ratesNode.put("cart_to_purchase", ratio(purchaseSessions, cartSessions))
    ratesNode.put("view_to_purchase", ratio(purchaseSessions, viewSessions))

    val sessionsNode = root.putObject("sessions")
    sessionsNode.put("count", durationRow.getLong(0))
    sessionsNode.put("avg_duration_seconds", round2(durationRow.getDouble(1)))

    val topNode = root.putArray("top_products_by_category")
    topRows.foreach { row =>
      val item = topNode.addObject()
      item.put("category", row.getAs[String]("category"))
      item.put("rank", row.getAs[Int]("rank"))
      item.put("product_id", row.getAs[String]("product_id"))
      item.put("title", row.getAs[String]("title"))
      item.put("purchases", row.getAs[Long]("purchases"))
      item.put("revenue", round2(row.getAs[Double]("revenue")))
    }

    val qualityNode = root.putObject("data_quality")
    qualityNode.put("raw_events", metrics.rawEvents)
    qualityNode.put("cleaned_events", metrics.cleanedEvents)
    qualityNode.put("duplicates_removed", metrics.duplicatesRemoved)
    qualityNode.put("null_user_id", metrics.nullUserId)
    qualityNode.put("null_event_type", metrics.nullEventType)
    qualityNode.put("negative_price", metrics.negativePrice)
    qualityNode.put("invalid_timestamp", metrics.invalidTimestamp)
    qualityNode.put("unknown_event_type", metrics.unknownEventType)

    root
  }

  private def writeReport(report: ObjectNode, path: Path): Unit = {
    Files.createDirectories(path.getParent)
    val mapper = new ObjectMapper()
    Files.write(path, mapper.writerWithDefaultPrettyPrinter().writeValueAsBytes(report))
  }

  private def ratio(part: Long, total: Long): Double = {
    if (total == 0L) 0.0 else round4(part.toDouble / total.toDouble)
  }

  private def round2(value: Double): Double = {
    BigDecimal(value).setScale(2, RoundingMode.HALF_UP).toDouble
  }

  private def round4(value: Double): Double = {
    BigDecimal(value).setScale(4, RoundingMode.HALF_UP).toDouble
  }

  // ---------------------------------------------------------------------------
  // Profilage utilisateur : RFM + KMeans
  // ---------------------------------------------------------------------------

  private[analytics] def profileUsers(
      events: DataFrame,
      users: DataFrame,
      k: Int,
      seed: Long,
      referenceDate: LocalDate
  ): (DataFrame, Option[Double]) = {
    val referenceDateLiteral = lit(java.sql.Date.valueOf(referenceDate))
    val featureColumns = Array("frequency", "monetary", "n_views", "n_carts", "recency_days")

    val perUser = events.groupBy("user_id").agg(
      sum(when(col("event_type") === "purchase", 1).otherwise(0)).as("frequency"),
      sum(when(col("event_type") === "purchase", col("revenue")).otherwise(0.0)).as("monetary"),
      sum(when(col("event_type") === "view", 1).otherwise(0)).as("n_views"),
      sum(when(col("event_type") === "add_to_cart", 1).otherwise(0)).as("n_carts"),
      max(when(col("event_type") === "purchase", col("ts"))).as("last_purchase_ts"),
      max(col("ts")).as("last_event_ts")
    )
      .withColumn(
        "recency_days",
        greatest(
          datediff(
            referenceDateLiteral,
            coalesce(col("last_purchase_ts"), col("last_event_ts"))
          ),
          lit(0)
        ).cast("int")
      )
      .withColumn("frequency", col("frequency").cast("long"))
      .withColumn("monetary", coalesce(col("monetary"), lit(0.0)).cast("double"))
      .withColumn("n_views", col("n_views").cast("long"))
      .withColumn("n_carts", col("n_carts").cast("long"))

    val enriched = perUser.join(
      broadcast(users.select("user_id", "country", "signup_date").dropDuplicates("user_id")),
      Seq("user_id"),
      "left"
    )

    val nonBuyers = enriched.filter(col("frequency") === 0L).withColumn("segment", lit(0))
    val buyers = enriched.filter(col("frequency") > 0L)
    val buyerCount = buyers.count()

    val (buyersSegmented, silhouette) =
      if (buyerCount == 0L) {
        println("[Pipeline] Aucun acheteur: tous les utilisateurs sont en segment 0")
        (buyers.withColumn("segment", lit(1)), None)
      } else if (buyerCount < k) {
        println(s"[Pipeline] Acheteurs ($buyerCount) < k=$k: segmentation ML désactivée")
        (buyers.withColumn("segment", lit(1)), None)
      } else {
        val assembled = new VectorAssembler()
          .setInputCols(featureColumns)
          .setOutputCol("features")
          .transform(buyers)

        val scaled = new StandardScaler()
          .setInputCol("features")
          .setOutputCol("scaled_features")
          .setWithMean(true)
          .setWithStd(true)
          .fit(assembled)
          .transform(assembled)

        val model = new KMeans()
          .setK(k)
          .setSeed(seed)
          .setMaxIter(100)
          .setTol(1e-4)
          .setFeaturesCol("scaled_features")
          .setPredictionCol("cluster")
          .fit(scaled)

        val predicted = model.transform(scaled)
        val evaluator = new ClusteringEvaluator()
          .setFeaturesCol("scaled_features")
          .setPredictionCol("cluster")
          .setMetricName("silhouette")
        val score = Try(evaluator.evaluate(predicted)).toOption

        val segmented = predicted
          .withColumn("segment", (col("cluster") + 1).cast("int"))
          .drop("features", "scaled_features", "cluster")
        (segmented, score)
      }

    val all = nonBuyers.unionByName(buyersSegmented)
      .withColumn("updated_at", current_timestamp())
      .select(
        "user_id",
        "segment",
        "recency_days",
        "frequency",
        "monetary",
        "n_views",
        "n_carts",
        "country",
        "signup_date",
        "updated_at"
      )

    val stats = all.groupBy("segment").agg(
      count(lit(1)).as("users"),
      avg("frequency").as("avg_frequency"),
      avg("monetary").as("avg_monetary"),
      avg("recency_days").as("avg_recency_days"),
      avg("n_views").as("avg_views"),
      avg("n_carts").as("avg_carts")
    ).orderBy("segment").collect()

    stats.foreach { row =>
      println(s"[Pipeline] segment=${row.getAs[Int]("segment")} " +
        s"users=${row.getAs[Long]("users")} " +
        s"freq=${round2(row.getAs[Double]("avg_frequency"))} " +
        s"monetary=${round2(row.getAs[Double]("avg_monetary"))} " +
        s"recency=${round2(row.getAs[Double]("avg_recency_days"))} " +
        s"views=${round2(row.getAs[Double]("avg_views"))} " +
        s"carts=${round2(row.getAs[Double]("avg_carts"))}")
    }

    (all, silhouette)
  }

  // ---------------------------------------------------------------------------
  // Recommandations : co-occurrence pondérée et normalisée
  // ---------------------------------------------------------------------------

  private[analytics] case class RecommendationOutput(
      similarities: DataFrame,
      topProducts: DataFrame,
      capped: DataFrame
  )

  private[analytics] def capSessionProducts(events: DataFrame, cap: Int): DataFrame = {
    events
      .withColumn(
        "weight",
        when(col("event_type") === "purchase", lit(5))
          .when(col("event_type") === "add_to_cart", lit(3))
          .otherwise(lit(1))
      )
      .groupBy("user_id", "session_id", "product_id")
      .agg(max("weight").as("weight"), max("ts").as("last_ts"))
      .withColumn(
        "position",
        row_number().over(
          Window.partitionBy("session_id")
            .orderBy(desc("weight"), desc("last_ts"), asc("product_id"))
        )
      )
      .filter(col("position") <= cap)
      .drop("position")
  }

  private[analytics] def computeRecommendations(
      events: DataFrame,
      profiles: DataFrame,
      topN: Int,
      sessionCap: Int
  ): RecommendationOutput = {
    val capped = capSessionProducts(events, sessionCap)
      .persist(StorageLevel.MEMORY_AND_DISK)

    val profileSegments = profiles.select("user_id", "segment")
    val withSegment = capped
      .join(broadcast(profileSegments), Seq("user_id"), "left")
      .withColumn("segment", coalesce(col("segment"), lit(0)).cast("int"))
    val generic = capped.withColumn("segment", lit(-1))

    val segmentPopularity = popularity(withSegment)
    val genericPopularity = popularity(generic)

    val segmentSimilarities = rankPairs(
      scorePairs(buildPairs(withSegment), segmentPopularity),
      topN
    )
    val genericSimilarities = rankPairs(
      scorePairs(buildPairs(generic), genericPopularity),
      topN
    )

    val similarities = segmentSimilarities
      .unionByName(genericSimilarities)
      .filter(col("source_product_id") =!= col("recommended_product_id"))
      .select("source_product_id", "recommended_product_id", "segment", "score", "rank")

    val topProducts = rankProducts(segmentPopularity, topN)
      .unionByName(rankProducts(genericPopularity, topN))
      .select("segment", "product_id", "score", "rank")

    RecommendationOutput(similarities, topProducts, capped)
  }

  private def buildPairs(capped: DataFrame): DataFrame = {
    val left = capped.select(
      col("segment"),
      col("session_id"),
      col("product_id").as("source_product_id"),
      col("weight").as("w_source")
    )
    val right = capped.select(
      col("segment"),
      col("session_id"),
      col("product_id").as("recommended_product_id"),
      col("weight").as("w_reco")
    )

    val unordered = left
      .join(right, Seq("segment", "session_id"))
      .filter(col("source_product_id") < col("recommended_product_id"))
      .groupBy("segment", "source_product_id", "recommended_product_id")
      .agg(sum(col("w_source") * col("w_reco")).as("raw_score"))

    val reversed = unordered.select(
      col("segment"),
      col("recommended_product_id").as("source_product_id"),
      col("source_product_id").as("recommended_product_id"),
      col("raw_score")
    )

    unordered.unionByName(reversed)
  }

  private def popularity(capped: DataFrame): DataFrame = {
    capped.groupBy("segment", "product_id")
      .agg(sum("weight").as("popularity"))
  }

  private def scorePairs(pairs: DataFrame, productPopularity: DataFrame): DataFrame = {
    val sourcePopularity = productPopularity
      .withColumnRenamed("product_id", "source_product_id")
      .withColumnRenamed("popularity", "pop_source")
    val recommendedPopularity = productPopularity
      .withColumnRenamed("product_id", "recommended_product_id")
      .withColumnRenamed("popularity", "pop_reco")

    pairs
      .join(broadcast(sourcePopularity), Seq("segment", "source_product_id"))
      .join(broadcast(recommendedPopularity), Seq("segment", "recommended_product_id"))
      .withColumn("score", col("raw_score") / sqrt(col("pop_source") * col("pop_reco")))
      .filter(col("score") > 0.0)
  }

  private def rankPairs(scored: DataFrame, topN: Int): DataFrame = {
    scored
      .withColumn(
        "rank",
        row_number().over(
          Window.partitionBy("source_product_id", "segment")
            .orderBy(desc("score"), desc("raw_score"), asc("recommended_product_id"))
        )
      )
      .filter(col("rank") <= topN)
      .select("source_product_id", "recommended_product_id", "segment", "score", "rank")
  }

  private def rankProducts(productPopularity: DataFrame, topN: Int): DataFrame = {
    productPopularity
      .withColumn(
        "rank",
        row_number().over(
          Window.partitionBy("segment")
            .orderBy(desc("popularity"), asc("product_id"))
        )
      )
      .filter(col("rank") <= topN)
      .select(
        col("segment"),
        col("product_id"),
        col("popularity").cast("double").as("score"),
        col("rank")
      )
  }

  // ---------------------------------------------------------------------------
  // Écriture PostgreSQL : staging puis TRUNCATE + INSERT transactionnel
  // ---------------------------------------------------------------------------

  private case class TableLoad(
      data: DataFrame,
      target: String,
      staging: String,
      columns: Seq[String]
  )

  private def writePostgres(
      profiles: DataFrame,
      similarities: DataFrame,
      topProducts: DataFrame,
      config: Config
  ): Unit = {
    val loads = Seq(
      TableLoad(
        profiles,
        "reco_user_profiles",
        "reco_user_profiles_staging",
        Seq("user_id", "segment", "recency_days", "frequency", "monetary", "updated_at")
      ),
      TableLoad(
        similarities,
        "reco_item_similarities",
        "reco_item_similarities_staging",
        Seq("source_product_id", "recommended_product_id", "segment", "score", "rank")
      ),
      TableLoad(
        topProducts,
        "reco_segment_top_products",
        "reco_segment_top_products_staging",
        Seq("segment", "product_id", "score", "rank")
      )
    )

    val properties = new Properties()
    properties.setProperty("user", config.dbUser)
    properties.setProperty("password", config.dbPassword)
    properties.setProperty("driver", "org.postgresql.Driver")
    properties.setProperty("batchsize", "10000")

    loads.foreach { load =>
      truncateStaging(config, load.staging)
      load.data
        .select(load.columns.map(column => org.apache.spark.sql.functions.col(column)): _*)
        .write
        .mode("append")
        .jdbc(config.jdbcUrl, load.staging, properties)
    }

    publish(config, loads)
  }

  private def truncateStaging(config: Config, staging: String): Unit = {
    val connection = openConnection(config)
    try {
      val statement = connection.createStatement()
      try {
        statement.executeUpdate(s"TRUNCATE TABLE ${quoteIdentifier(staging)}")
      } finally {
        statement.close()
      }
    } finally {
      connection.close()
    }
  }

  private def publish(config: Config, loads: Seq[TableLoad]): Unit = {
    val connection = openConnection(config)
    connection.setAutoCommit(false)
    val statement = connection.createStatement()
    try {
      loads.foreach { load =>
        statement.executeUpdate(s"TRUNCATE TABLE ${quoteIdentifier(load.target)}")
        val columns = load.columns.map(quoteIdentifier).mkString(", ")
        statement.executeUpdate(
          s"INSERT INTO ${quoteIdentifier(load.target)} ($columns) " +
            s"SELECT $columns FROM ${quoteIdentifier(load.staging)}"
        )
        statement.executeUpdate(s"TRUNCATE TABLE ${quoteIdentifier(load.staging)}")
      }
      connection.commit()
      println("[Pipeline] Publication PostgreSQL terminée (TRUNCATE + INSERT transactionnel)")
    } catch {
      case error: Throwable =>
        connection.rollback()
        throw error
    } finally {
      statement.close()
      connection.close()
    }
  }

  private def openConnection(config: Config): Connection = {
    Class.forName("org.postgresql.Driver")
    DriverManager.getConnection(config.jdbcUrl, config.dbUser, config.dbPassword)
  }

  private def quoteIdentifier(value: String): String = {
    "\"" + value.replace("\"", "\"\"") + "\""
  }


  private def printUsage(): Unit = {
    println(
      """Usage: PipelineJob [options]
        |
        |Options:
        |  --events PATH             Événements JSONL (défaut: data/raw/events.json)
        |  --products PATH           Produits JSONL (défaut: data/raw/products.json)
        |  --users PATH              Utilisateurs JSONL (défaut: data/raw/users.json)
        |  --output-dir PATH         Répertoire Parquet/rapport (défaut: data)
        |  --jdbc-url URL            URL JDBC PostgreSQL
        |  --db-user USER            Utilisateur PostgreSQL
        |  --db-password PASSWORD    Mot de passe PostgreSQL
        |  --top-n N                 Top N recommandations (défaut: 10)
        |  --session-cap N           Produits max par session (défaut: 50)
        |  --k N                     Nombre de clusters KMeans (défaut: 3)
        |  --seed N                  Graine KMeans (défaut: 42)
        |  --shuffle-partitions N    Partitions Spark (défaut: 200)
        |  --help                    Affiche cette aide
        |""".stripMargin
    )
  }
}
