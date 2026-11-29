package com.okit.analytics

import org.apache.spark.sql.{DataFrame, Row, SparkSession}
import org.apache.spark.sql.functions._
import org.apache.spark.sql.types._
import org.scalatest.BeforeAndAfterAll
import org.scalatest.funsuite.AnyFunSuite

import java.nio.file.Files
import java.sql.{Date, Timestamp}
import java.time.{Instant, LocalDate}

class PipelineSpec extends AnyFunSuite with BeforeAndAfterAll {

  private var spark: SparkSession = _

  private val rawEventSchema = StructType(Seq(
    StructField("event_id", StringType, nullable = true),
    StructField("user_id", StringType, nullable = true),
    StructField("session_id", StringType, nullable = true),
    StructField("product_id", StringType, nullable = true),
    StructField("event_type", StringType, nullable = true),
    StructField("price", DoubleType, nullable = true),
    StructField("ts", StringType, nullable = true)
  ))

  private val eventSchema = StructType(Seq(
    StructField("event_id", StringType, nullable = true),
    StructField("user_id", StringType, nullable = true),
    StructField("session_id", StringType, nullable = true),
    StructField("product_id", StringType, nullable = true),
    StructField("event_type", StringType, nullable = true),
    StructField("price", DoubleType, nullable = true),
    StructField("revenue", DoubleType, nullable = true),
    StructField("ts", TimestampType, nullable = true),
    StructField("event_date", DateType, nullable = true)
  ))

  private val profileSchema = StructType(Seq(
    StructField("user_id", StringType, nullable = false),
    StructField("segment", IntegerType, nullable = false)
  ))

  private val userSchema = StructType(Seq(
    StructField("user_id", StringType, nullable = false),
    StructField("country", StringType, nullable = true),
    StructField("signup_date", StringType, nullable = true)
  ))

  override def beforeAll(): Unit = {
    super.beforeAll()
    val warehouse = Files.createTempDirectory("okit-pipeline-spec").toString
    spark = SparkSession.builder()
      .master("local[2]")
      .appName("okit-pipeline-spec")
      .config("spark.ui.enabled", "false")
      .config("spark.sql.shuffle.partitions", "2")
      .config("spark.sql.adaptive.enabled", "true")
      .config("spark.sql.session.timeZone", "UTC")
      .config("spark.sql.warehouse.dir", warehouse)
      .config("spark.driver.host", "127.0.0.1")
      .getOrCreate()
    spark.sparkContext.setLogLevel("ERROR")
  }

  override def afterAll(): Unit = {
    try {
      if (spark != null) spark.stop()
    } finally {
      super.afterAll()
    }
  }

  private def df(rows: Seq[Row], schema: StructType): DataFrame = {
    spark.createDataFrame(spark.sparkContext.parallelize(rows), schema)
  }

  private def timestamp(value: String): Timestamp = {
    Timestamp.from(Instant.parse(value))
  }

  private def date(value: String): Date = {
    Date.valueOf(LocalDate.parse(value))
  }

  test("nettoyage : rejets, revenus, timestamp et déduplication") {
    val raw = df(Seq(
      Row("e1", "u1", "s1", "p1", "purchase", 10.0, "2026-01-01T10:00:00Z"),
      Row("e2", "u1", "s1", "p1", "purchase", 10.0, "2026-01-01T10:00:00Z"),
      Row("e3", "u1", "s1", "p2", "view", null, "2026-01-01T10:05:00Z"),
      Row("e4", null, "s2", "p1", "view", 0.0, "2026-01-01T10:06:00Z"),
      Row("e5", "u2", "s2", "p1", null, 0.0, "2026-01-01T10:07:00Z"),
      Row("e6", "u2", "s2", "p1", "purchase", -5.0, "2026-01-01T10:08:00Z"),
      Row("e7", "u3", "s3", "p1", "view", 0.0, "not-a-timestamp"),
      Row("e8", "u3", "s3", "p1", "wishlist", 0.0, "2026-01-01T10:09:00Z"),
      Row("e9", "u1", "s1", "p1", "add_to_cart", 0.0, "2026-01-01T10:10:00Z")
    ), rawEventSchema)

    val cleaned = PipelineJob.cleanEvents(raw)
    val rows = cleaned.collect()

    assert(rows.length == 3)
    assert(rows.forall(row => row.getAs[String]("user_id") != null))
    assert(rows.forall(row => row.getAs[String]("event_type") != null))
    assert(rows.forall(row => row.getAs[Date]("event_date") == date("2026-01-01")))

    val purchase = rows.find(_.getAs[String]("event_id") == "e1").get
    val view = rows.find(_.getAs[String]("event_id") == "e3").get
    val cart = rows.find(_.getAs[String]("event_id") == "e9").get
    assert(purchase.getAs[Double]("revenue") == 10.0)
    assert(view.getAs[Double]("revenue") == 0.0)
    assert(cart.getAs[Double]("revenue") == 0.0)

    val metrics = PipelineJob.cleaningMetrics(raw, cleaned)
    assert(metrics.rawEvents == 9L)
    assert(metrics.cleanedEvents == 3L)
    assert(metrics.nullUserId == 1L)
    assert(metrics.nullEventType == 1L)
    assert(metrics.negativePrice == 1L)
    assert(metrics.invalidTimestamp == 1L)
    assert(metrics.unknownEventType == 1L)
    assert(metrics.duplicatesRemoved == 1L)
  }

  test("cap de session : 50 produits maximum, les plus pondérés et récents") {
    val base = Instant.parse("2026-01-01T10:00:00Z")
    val rows = (1 to 60).map { i =>
      val productId = f"p$i%03d"
      val eventType =
        if (i == 1) "purchase"
        else if (i == 2) "add_to_cart"
        else "view"
      val price = if (i == 1) 10.0 else 0.0
      val eventInstant =
        if (i == 1) base.plusSeconds(1000)
        else if (i == 2) base.plusSeconds(999)
        else base.plusSeconds(i.toLong)
      Row(
        f"e$i%03d",
        "u1",
        "s1",
        productId,
        eventType,
        price,
        price,
        Timestamp.from(eventInstant),
        date("2026-01-01")
      )
    }

    val capped = PipelineJob.capSessionProducts(df(rows, eventSchema), 50)
    val products = capped.select("product_id").collect()
      .map(_.getString(0))
      .toSet

    assert(products.size == 50)
    assert(products.contains("p001"))
    assert(products.contains("p002"))
    assert(products.contains("p060"))
    assert(!products.contains("p003"))
  }

  test("normalisation du score : popularité intrinsèque prise en compte") {
    val base = Instant.parse("2026-01-01T00:00:00Z")
    val rows = scala.collection.mutable.ArrayBuffer.empty[Row]
    var counter = 0

    def addEvent(user: String, session: String, product: String, instant: Instant): Unit = {
      rows += Row(
        f"e$counter%06d",
        user,
        session,
        product,
        "view",
        0.0,
        0.0,
        Timestamp.from(instant),
        date("2026-01-01")
      )
      counter += 1
    }

    // A est très populaire seul : sa popularité intrinsèque est forte.
    (0 until 100).foreach { i =>
      addEvent("uA", f"sA$i%03d", "A", base.plusSeconds(i.toLong))
    }

    // A et B ne co-occurrent qu'une fois.
    addEvent("u1", "sAB", "A", base.plusSeconds(1000))
    addEvent("u1", "sAB", "B", base.plusSeconds(1001))

    // C et D co-occurrent deux fois, avec une popularité faible et égale.
    addEvent("uC", "sCD1", "C", base.plusSeconds(2000))
    addEvent("uC", "sCD1", "D", base.plusSeconds(2001))
    addEvent("uC", "sCD2", "C", base.plusSeconds(2002))
    addEvent("uC", "sCD2", "D", base.plusSeconds(2003))

    val profiles = df(Seq(
      Row("uA", 1),
      Row("u1", 1),
      Row("uC", 2)
    ), profileSchema)

    val result = PipelineJob.computeRecommendations(
      df(rows.toSeq, eventSchema),
      profiles,
      topN = 10,
      sessionCap = 50
    )

    val generic = result.similarities.filter(col("segment") === -1).collect()

    def score(source: String, recommended: String): Double = {
      generic
        .find(row =>
          row.getAs[String]("source_product_id") == source &&
            row.getAs[String]("recommended_product_id") == recommended
        )
        .map(_.getAs[Double]("score"))
        .getOrElse(fail(s"Similarité absente: $source -> $recommended"))
    }

    val abScore = score("A", "B")
    val cdScore = score("C", "D")

    assert(abScore > 0.0)
    assert(cdScore > abScore)
    assert(result.similarities
      .filter(col("source_product_id") === col("recommended_product_id"))
      .count() == 0L)
    assert(result.similarities.agg(max(col("rank"))).first().getInt(0) <= 10)
    assert(result.topProducts.filter(col("segment") === -1).count() > 0L)

    result.capped.unpersist()
  }

  test("profilage : non-acheteurs isolés en segment 0, acheteurs en 1-3") {
    val base = Instant.parse("2026-01-01T10:00:00Z")
    val rows = scala.collection.mutable.ArrayBuffer.empty[Row]
    var counter = 0

    def addEvent(
        user: String,
        session: String,
        product: String,
        eventType: String,
        price: Double,
        instant: Instant
    ): Unit = {
      rows += Row(
        f"e$counter%06d",
        user,
        session,
        product,
        eventType,
        price,
        if (eventType == "purchase") price else 0.0,
        Timestamp.from(instant),
        date("2026-01-15")
      )
      counter += 1
    }

    val buyerSpecs = Seq(
      ("u1", 5, 100.0, 3, 2, 0),
      ("u2", 3, 50.0, 2, 1, 1),
      ("u3", 1, 20.0, 1, 0, 2),
      ("u4", 2, 30.0, 4, 2, 3),
      ("u5", 4, 75.0, 2, 3, 4),
      ("u6", 1, 10.0, 0, 1, 5)
    )

    buyerSpecs.foreach { case (user, purchases, price, views, carts, dayOffset) =>
      (0 until purchases).foreach { i =>
        addEvent(
          user,
          s"${user}_buy_$i",
          "p1",
          "purchase",
          price,
          base.plusSeconds(dayOffset.toLong * 86400L + i.toLong * 60L)
        )
      }
      (0 until views).foreach { i =>
        addEvent(
          user,
          s"${user}_view_$i",
          "p2",
          "view",
          0.0,
          base.plusSeconds(dayOffset.toLong * 86400L + 100L + i.toLong)
        )
      }
      (0 until carts).foreach { i =>
        addEvent(
          user,
          s"${user}_cart_$i",
          "p3",
          "add_to_cart",
          0.0,
          base.plusSeconds(dayOffset.toLong * 86400L + 200L + i.toLong)
        )
      }
    }

    (7 to 10).foreach { i =>
      val user = s"u$i"
      addEvent(user, s"${user}_view_1", "p2", "view", 0.0, base.plusSeconds(i.toLong * 86400L))
      addEvent(user, s"${user}_view_2", "p3", "view", 0.0, base.plusSeconds(i.toLong * 86400L + 10L))
      addEvent(user, s"${user}_cart", "p2", "add_to_cart", 0.0, base.plusSeconds(i.toLong * 86400L + 20L))
    }

    val users = (1 to 10).map(i => Row(s"u$i", "FR", "2025-01-01"))

    val (profiles, silhouette) = PipelineJob.profileUsers(
      df(rows.toSeq, eventSchema),
      df(users, userSchema),
      k = 3,
      seed = 42L,
      referenceDate = LocalDate.of(2026, 1, 31)
    )

    val collected = profiles.collect()
    val nonBuyers = collected.filter(_.getAs[Int]("segment") == 0)
    val buyers = collected.filter(_.getAs[Long]("frequency") > 0L)

    assert(collected.length == 10)
    assert(nonBuyers.length == 4)
    assert(buyers.length == 6)
    assert(nonBuyers.forall(_.getAs[Long]("frequency") == 0L))
    assert(nonBuyers.forall(_.getAs[Double]("monetary") == 0.0))
    assert(buyers.forall(row => Set(1, 2, 3).contains(row.getAs[Int]("segment"))))
    assert(collected.forall(_.getAs[Int]("recency_days") >= 0))
    assert(!collected.exists(_.getAs[Int]("recency_days") == 999))
    assert(silhouette.forall(score => score >= -1.0 && score <= 1.0))
  }
}
