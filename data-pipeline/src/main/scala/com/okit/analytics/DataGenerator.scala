package com.okit.analytics

import com.fasterxml.jackson.core.JsonProcessingException
import com.fasterxml.jackson.databind.{JsonNode, ObjectMapper}

import java.nio.charset.StandardCharsets
import java.nio.file.{Files, Path, Paths}
import java.security.MessageDigest
import java.time.format.DateTimeFormatter
import java.time.{Instant, LocalDate, ZoneOffset}
import scala.collection.JavaConverters._
import scala.collection.mutable
import scala.collection.mutable.ArrayBuffer
import scala.io.Source
import scala.math.BigDecimal.RoundingMode
import scala.util.{Random, Try}

/**
 * Générateur de données synthétiques O-Kit.
 *
 * Il produit trois fichiers JSONL dans le répertoire de sortie :
 *   - events.json  : événements clickstream
 *   - products.json: catalogue utilisé par le pipeline
 *   - users.json   : utilisateurs pseudonymisés
 *
 * Exemple :
 *   sbt "runMain com.okit.analytics.DataGenerator --num-events 300000"
 */
object DataGenerator {

  // ---------------------------------------------------------------------------
  // Modèles
  // ---------------------------------------------------------------------------

  private case class Product(id: String, title: String, category: String, price: Double)

  private case class Config(
      numEvents: Long = 300000L,
      numUsers: Int = 50000,
      numProducts: Int = 200,
      outputDir: String = "data/raw",
      seed: Long = 42L,
      days: Int = 30,
      endDate: LocalDate = LocalDate.now(ZoneOffset.UTC),
      productsSource: Option[String] = None,
      hashSalt: String = "okit-dev-salt",
      nonBuyerRatio: Double = 0.2,
      heroProductId: String = "p0001"
  )

  private object Config {
    def fromArgs(args: Array[String]): Config = {
      val m = Cli.parse(args)

      val numEvents = m.get("num-events").map(_.toLong).getOrElse(300000L)
      require(numEvents > 0, "--num-events doit être strictement positif")

      val defaultUsers =
        math.max(1000, math.min(500000L, numEvents / 6L).toInt)
      val numUsers = m.get("num-users").map(_.toInt).getOrElse(defaultUsers)
      require(numUsers >= 2, "--num-users doit être >= 2")
      require(numUsers <= 2000000, "--num-users est limité à 2 000 000")

      val numProducts = m.get("num-products").map(_.toInt).getOrElse(200)
      require(numProducts >= 1, "--num-products doit être >= 1")
      require(numProducts <= 100000, "--num-products est limité à 100 000")

      val days = m.get("days").map(_.toInt).getOrElse(30)
      require(days > 0 && days <= 36500, "--days doit être compris entre 1 et 36500")

      val endDate = m
        .get("end-date")
        .map { value =>
          Try(LocalDate.parse(value)).getOrElse(
            throw new IllegalArgumentException(s"--end-date invalide: $value (format attendu AAAA-MM-JJ)")
          )
        }
        .getOrElse(LocalDate.now(ZoneOffset.UTC))

      val nonBuyerRatio = m.get("non-buyer-ratio").map(_.toDouble).getOrElse(0.2)
      require(nonBuyerRatio >= 0.0 && nonBuyerRatio < 1.0,
        "--non-buyer-ratio doit être dans [0, 1[")

      Config(
        numEvents = numEvents,
        numUsers = numUsers,
        numProducts = numProducts,
        outputDir = m.getOrElse("output-dir", "data/raw"),
        seed = m.get("seed").map(_.toLong).getOrElse(42L),
        days = days,
        endDate = endDate,
        productsSource = m.get("products-source"),
        hashSalt = m.get("hash-salt")
          .orElse(sys.env.get("OKIT_HASH_SALT"))
          .getOrElse("okit-dev-salt"),
        nonBuyerRatio = nonBuyerRatio,
        heroProductId = m.getOrElse("hero-product-id", "p0001")
      )
    }
  }

  private object Cli {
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
  // Catalogue produits
  // ---------------------------------------------------------------------------

  private object ProductCatalog {

    def load(source: Option[String], syntheticCount: Int): Vector[Product] = {
      source match {
        case None =>
          synthetic(syntheticCount)
        case Some(pathAsString) =>
          val path = Paths.get(pathAsString)
          if (!Files.exists(path)) {
            throw new IllegalArgumentException(s"Fichier catalogue introuvable: $pathAsString")
          }
          val lowerName = path.getFileName.toString.toLowerCase
          val loaded =
            if (lowerName.endsWith(".csv")) loadCsv(path)
            else if (lowerName.endsWith(".json") || lowerName.endsWith(".jsonl")) loadJson(path)
            else throw new IllegalArgumentException(
              s"Format catalogue non supporté: $pathAsString (attendu .json, .jsonl ou .csv)"
            )
          val unique = dedupe(loaded)
          if (unique.isEmpty) {
            throw new IllegalArgumentException(s"Aucun produit valide dans $pathAsString")
          }
          if (unique.size < 2) {
            println(s"[DataGenerator] ATTENTION: le catalogue ne contient qu'un produit (${unique.head.id})")
          }
          println(s"[DataGenerator] Catalogue chargé depuis $pathAsString: ${unique.size} produits")
          unique
      }
    }

    private def synthetic(count: Int): Vector[Product] = {
      val categories = Vector(
        "Maillots", "Chaussures", "Accessoires", "Shorts",
        "Vestes", "Ballons", "Casquettes", "Sacs"
      )
      (1 to count).map { i =>
        val id = String.format(java.util.Locale.ROOT, "p%04d", Int.box(i))
        val category = categories((i - 1) % categories.size)
        val price = round2(19.99 + ((i * 137) % 13001) / 100.0)
        val title = if (i == 1) "Produit phare O-Kit" else s"Produit $category $i"
        Product(id, title, category, math.min(price, 149.99))
      }.toVector
    }

    private def loadCsv(path: Path): Vector[Product] = {
      val source = Source.fromFile(path.toFile, "UTF-8")
      try {
        val lines = source.getLines().toVector.filter(_.trim.nonEmpty)
        if (lines.isEmpty) {
          throw new IllegalArgumentException(s"Catalogue CSV vide: $path")
        }
        val header = parseCsvLine(lines.head.replace("\uFEFF", "")).map(normalizeHeader)
        val idIdx = findColumn(header, "product_id", "id", "id_produit", "idproduit")
          .getOrElse(throw new IllegalArgumentException(s"Colonne product_id absente dans $path"))
        val priceIdx = findColumn(header, "price", "prix", "prix_de_base", "prixdebase", "prix_ttc", "prixttc")
          .getOrElse(throw new IllegalArgumentException(s"Colonne price absente dans $path"))
        val titleIdx = findColumn(header, "title", "titre", "nom")
        val categoryIdx = findColumn(header, "category", "categorie", "category_name", "nomcategorie", "equipe", "nom_equipe")

        lines.tail.flatMap { line =>
          val columns = parseCsvLine(line)
          val id = valueAt(columns, Some(idIdx))
          val price = valueAt(columns, Some(priceIdx)).flatMap(v => Try(v.replace(",", ".").toDouble).toOption)
          (id, price) match {
            case (Some(productId), Some(productPrice)) if productPrice > 0.0 =>
              val title = valueAt(columns, titleIdx).getOrElse(s"Produit $productId")
              val category = valueAt(columns, categoryIdx).getOrElse("Divers")
              Some(Product(productId, title, category, round2(productPrice)))
            case _ => None
          }
        }
      } finally {
        source.close()
      }
    }

    private def loadJson(path: Path): Vector[Product] = {
      val content = new String(Files.readAllBytes(path), StandardCharsets.UTF_8).trim
      if (content.isEmpty) {
        throw new IllegalArgumentException(s"Catalogue JSON vide: $path")
      }
      val mapper = new ObjectMapper()
      if (content.startsWith("[")) {
        val root = mapper.readTree(content)
        root.elements().asScala.toVector.flatMap(nodeToProduct)
      } else {
        val lines = content.split("\\r?\\n").toVector.filter(_.trim.nonEmpty)
        val objectLines = lines.count(_.trim.startsWith("{"))
        if (objectLines > 1) {
          lines.flatMap { line =>
            try nodeToProduct(mapper.readTree(line))
            catch { case _: JsonProcessingException => None }
          }
        } else {
          val root = mapper.readTree(content)
          if (root.has("products")) {
            root.get("products").elements().asScala.toVector.flatMap(nodeToProduct)
          } else if (root.has("items")) {
            root.get("items").elements().asScala.toVector.flatMap(nodeToProduct)
          } else {
            nodeToProduct(root).toVector
          }
        }
      }
    }

    private def nodeToProduct(node: JsonNode): Option[Product] = {
      if (node == null || node.isNull) {
        None
      } else {
        val id = text(node, "product_id", "id", "id_produit", "idProduit")
        val price = number(node, "price", "prix", "prix_de_base", "prixDeBase", "prix_ttc", "prixTTC")
        (id, price) match {
          case (Some(productId), Some(productPrice)) if productPrice > 0.0 =>
            val title = text(node, "title", "titre", "nom").getOrElse(s"Produit $productId")
            val category = text(node, "category", "categorie", "category_name", "nomCategorie", "equipe", "nomEquipe")
              .getOrElse("Divers")
            Some(Product(productId, title, category, round2(productPrice)))
          case _ => None
        }
      }
    }

    private def text(node: JsonNode, names: String*): Option[String] = {
      names.iterator
        .map(name => node.get(name))
        .find(value => value != null && !value.isNull)
        .map(_.asText().trim)
        .filter(_.nonEmpty)
    }

    private def number(node: JsonNode, names: String*): Option[Double] = {
      names.iterator
        .map(name => node.get(name))
        .find(value => value != null && !value.isNull)
        .flatMap { value =>
          if (value.isNumber) Some(value.asDouble())
          else Try(value.asText().trim.replace(",", ".").toDouble).toOption
        }
    }

    private def findColumn(header: Vector[String], names: String*): Option[Int] = {
      names.iterator.map(name => header.indexOf(normalizeHeader(name))).find(_ >= 0)
    }

    private def normalizeHeader(value: String): String = {
      value.trim.toLowerCase.replaceAll("[^a-z0-9]", "")
    }

    private def valueAt(columns: Vector[String], index: Option[Int]): Option[String] = {
      index.flatMap(i => columns.lift(i)).map(_.trim).filter(_.nonEmpty)
    }

    private def parseCsvLine(line: String): Vector[String] = {
      val result = ArrayBuffer.empty[String]
      val current = new StringBuilder
      var inQuotes = false
      var i = 0
      while (i < line.length) {
        val c = line.charAt(i)
        if (inQuotes) {
          if (c == '"') {
            if (i + 1 < line.length && line.charAt(i + 1) == '"') {
              current.append('"')
              i += 1
            } else {
              inQuotes = false
            }
          } else {
            current.append(c)
          }
        } else if (c == '"') {
          inQuotes = true
        } else if (c == ',') {
          result += current.toString()
          current.clear()
        } else {
          current.append(c)
        }
        i += 1
      }
      result += current.toString()
      result.toVector
    }

    private def dedupe(products: Vector[Product]): Vector[Product] = {
      val seen = mutable.HashSet.empty[String]
      products.filter(product => seen.add(product.id))
    }
  }

  // ---------------------------------------------------------------------------
  // Génération
  // ---------------------------------------------------------------------------

  def main(args: Array[String]): Unit = {
    if (args.contains("--help") || args.contains("-h")) {
      printUsage()
      return
    }
    try {
      val config = Config.fromArgs(args)
      val catalog = ProductCatalog.load(config.productsSource, config.numProducts)
      generate(config, catalog)
    } catch {
      case e: IllegalArgumentException =>
        System.err.println(s"[DataGenerator] ERREUR: ${e.getMessage}")
        printUsage()
        sys.exit(1)
    }
  }

  private def generate(config: Config, catalog: Vector[Product]): Unit = {
    val startedAt = System.currentTimeMillis()
    val outputDir = Paths.get(config.outputDir)
    Files.createDirectories(outputDir)

    val heroId =
      if (catalog.exists(_.id == config.heroProductId)) config.heroProductId
      else {
        val fallback = catalog.head.id
        println(s"[DataGenerator] Produit phare ${config.heroProductId} absent, utilisation de $fallback")
        fallback
      }
    val heroProduct = catalog.find(_.id == heroId).getOrElse(catalog.head)
    val nonHeroProducts = catalog.filterNot(_.id == heroId)
    val nonHeroWeights = nonHeroProducts.indices.map(i => 1.0 / math.pow(i + 1, 0.8)).toVector
    val nonHeroCumulative = nonHeroWeights.scanLeft(0.0)(_ + _).tail
    val nonHeroTotal = nonHeroCumulative.lastOption.getOrElse(0.0)

    val random = new Random(config.seed)
    val nonBuyerCount =
      if (config.nonBuyerRatio <= 0.0) 0
      else math.min(config.numUsers - 1,
        math.max(1, math.floor(config.numUsers * config.nonBuyerRatio).toInt))
    val buyerFlags = Array.tabulate(config.numUsers)(index => index >= nonBuyerCount)

    val digest = MessageDigest.getInstance("SHA-256")
    val userIds = Array.tabulate(config.numUsers) { index =>
      pseudonymize(String.format(java.util.Locale.ROOT, "u%08d", Int.box(index + 1)), config.hashSalt, digest)
    }
    val countries = Vector("FR", "BE", "CH", "CA", "DE", "ES", "IT", "GB", "NL", "PT")
    val signupDates = Array.fill(config.numUsers)(config.endDate.minusDays(random.nextInt(366).toLong).toString)

    writeProducts(outputDir.resolve("products.json"), catalog)
    writeUsers(outputDir.resolve("users.json"), userIds, countries, signupDates)

    val endInstant = config.endDate.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant
    val secondsWindow = config.days.toLong * 86400L

    var baseEvents = 0L
    var writtenLines = 0L
    var sessionCounter = 0L
    var eventCounter = 0L
    var heroEvents = 0L
    var duplicateCount = 0L
    var nullUserCount = 0L
    var nullTypeCount = 0L
    var negativePriceCount = 0L
    var badTimestampCount = 0L

    val eventsWriter = Files.newBufferedWriter(outputDir.resolve("events.json"), StandardCharsets.UTF_8)
    try {
      while (baseEvents < config.numEvents) {
        val userIndex = random.nextInt(config.numUsers)
        val isBuyer = buyerFlags(userIndex)
        val sessionId = padded("sess_", sessionCounter)
        sessionCounter += 1

        val sessionStart = endInstant.minusSeconds(
          (random.nextDouble() * secondsWindow.toDouble).toLong
        )
        val sessionEventCount = 1 + random.nextInt(12)
        var offsetSeconds = 0L
        var hasCart = false
        var lastCartProduct = catalog.head
        var index = 0

        while (index < sessionEventCount && baseEvents < config.numEvents) {
          val eventType =
            if (index == 0) "view"
            else if (isBuyer && hasCart && random.nextDouble() < 0.35) "purchase"
            else if (random.nextDouble() < 0.30) "add_to_cart"
            else "view"

          val product =
            if (eventType == "purchase" && hasCart && random.nextDouble() < 0.70) lastCartProduct
            else pickProduct(random, catalog, heroProduct, nonHeroProducts, nonHeroCumulative, nonHeroTotal)

          if (eventType == "add_to_cart") {
            hasCart = true
            lastCartProduct = product
          }

          val basePrice = if (eventType == "purchase") product.price else 0.0
          offsetSeconds += 5L + random.nextInt(176).toLong
          val eventInstant = sessionStart.plusSeconds(offsetSeconds)

          val nullUser = random.nextDouble() < 0.002
          val nullType = random.nextDouble() < 0.001
          val negativePrice = eventType == "purchase" && random.nextDouble() < 0.002
          val badTimestamp = random.nextDouble() < 0.001
          val duplicate = random.nextDouble() < 0.005

          val eventId = padded("evt_", eventCounter)
          eventCounter += 1
          baseEvents += 1

          if (product.id == heroId) heroEvents += 1
          if (negativePrice) negativePriceCount += 1
          if (badTimestamp) badTimestampCount += 1

          val userForLine = if (nullUser) {
            nullUserCount += 1
            None
          } else {
            Some(userIds(userIndex))
          }
          val typeForLine = if (nullType) {
            nullTypeCount += 1
            None
          } else {
            Some(eventType)
          }
          val timestamp = if (badTimestamp) "not-a-timestamp" else DateTimeFormatter.ISO_INSTANT.format(eventInstant)
          val price = if (negativePrice) -basePrice else basePrice

          val line = eventLine(eventId, userForLine, sessionId, product.id, typeForLine, price, timestamp)
          eventsWriter.write(line)
          eventsWriter.newLine()
          writtenLines += 1

          if (duplicate) {
            eventsWriter.write(line)
            eventsWriter.newLine()
            writtenLines += 1
            duplicateCount += 1
          }

          index += 1
        }

        if (baseEvents % 100000L == 0L) {
          println(s"[DataGenerator] $baseEvents événements générés...")
        }
      }
    } finally {
      eventsWriter.close()
    }

    val elapsedSeconds = (System.currentTimeMillis() - startedAt) / 1000.0
    val heroShare = if (baseEvents == 0L) 0.0 else heroEvents.toDouble * 100.0 / baseEvents.toDouble

    println(s"[DataGenerator] Répertoire de sortie: ${outputDir.toAbsolutePath}")
    println(s"[DataGenerator] Produits: ${catalog.size}, utilisateurs: ${config.numUsers} (non-acheteurs: $nonBuyerCount)")
    println(s"[DataGenerator] Événements de base: $baseEvents, lignes écrites: $writtenLines")
    println(s"[DataGenerator] Part du produit phare $heroId: ${fmt(heroShare)} %")
    println(s"[DataGenerator] Anomalies: doublons=$duplicateCount, user_id null=$nullUserCount, " +
      s"event_type null=$nullTypeCount, prix négatifs=$negativePriceCount, ts invalides=$badTimestampCount")
    println(s"[DataGenerator] Terminé en ${fmt(elapsedSeconds)} s")
  }

  private def writeProducts(path: Path, products: Vector[Product]): Unit = {
    val writer = Files.newBufferedWriter(path, StandardCharsets.UTF_8)
    try {
      products.foreach { product =>
        val line = s"""{"product_id":"${jsonEscape(product.id)}","title":"${jsonEscape(product.title)}",""" +
          s""""category":"${jsonEscape(product.category)}","price":${fmtPrice(product.price)}}"""
        writer.write(line)
        writer.newLine()
      }
    } finally {
      writer.close()
    }
  }

  private def writeUsers(
      path: Path,
      userIds: Array[String],
      countries: Vector[String],
      signupDates: Array[String]
  ): Unit = {
    val writer = Files.newBufferedWriter(path, StandardCharsets.UTF_8)
    try {
      var i = 0
      while (i < userIds.length) {
        val line = s"""{"user_id":"${userIds(i)}","country":"${countries(i % countries.size)}",""" +
          s""""signup_date":"${signupDates(i)}"}"""
        writer.write(line)
        writer.newLine()
        i += 1
      }
    } finally {
      writer.close()
    }
  }

  private def eventLine(
      eventId: String,
      userId: Option[String],
      sessionId: String,
      productId: String,
      eventType: Option[String],
      price: Double,
      timestamp: String
  ): String = {
    val userJson = userId.map(value => "\"" + jsonEscape(value) + "\"").getOrElse("null")
    val typeJson = eventType.map(value => "\"" + jsonEscape(value) + "\"").getOrElse("null")
    s"""{"event_id":"${jsonEscape(eventId)}","user_id":$userJson,""" +
      s""""session_id":"${jsonEscape(sessionId)}","product_id":"${jsonEscape(productId)}",""" +
      s""""event_type":$typeJson,"price":${fmtPrice(price)},"ts":"${jsonEscape(timestamp)}"}"""
  }

  private def pickProduct(
      random: Random,
      catalog: Vector[Product],
      heroProduct: Product,
      nonHeroProducts: Vector[Product],
      nonHeroCumulative: Vector[Double],
      nonHeroTotal: Double
  ): Product = {
    if (catalog.size == 1) {
      catalog.head
    } else if (random.nextDouble() < 0.15) {
      heroProduct
    } else {
      val target = random.nextDouble() * nonHeroTotal
      var low = 0
      var high = nonHeroCumulative.length - 1
      while (low < high) {
        val middle = (low + high) / 2
        if (nonHeroCumulative(middle) < target) low = middle + 1
        else high = middle
      }
      nonHeroProducts(low)
    }
  }

  private def pseudonymize(value: String, salt: String, digest: MessageDigest): String = {
    digest.update(salt.getBytes(StandardCharsets.UTF_8))
    digest.update(':'.toByte)
    val bytes = digest.digest(value.getBytes(StandardCharsets.UTF_8))
    val result = new StringBuilder(32)
    var i = 0
    while (i < 16) {
      result.append(String.format(java.util.Locale.ROOT, "%02x", Int.box(bytes(i) & 0xff)))
      i += 1
    }
    result.toString()
  }

  private def padded(prefix: String, value: Long): String = {
    prefix + String.format(java.util.Locale.ROOT, "%012d", java.lang.Long.valueOf(value))
  }

  private def fmtPrice(value: Double): String = {
    BigDecimal(value).setScale(2, RoundingMode.HALF_UP).toString
  }

  private def fmt(value: Double): String = {
    java.lang.String.format(java.util.Locale.ROOT, "%.2f", java.lang.Double.valueOf(value))
  }

  private def round2(value: Double): Double = {
    BigDecimal(value).setScale(2, RoundingMode.HALF_UP).toDouble
  }

  private def jsonEscape(value: String): String = {
    val builder = new StringBuilder(value.length + 8)
    value.foreach {
      case '"' => builder.append("\\\"")
      case '\\' => builder.append("\\\\")
      case '\b' => builder.append("\\b")
      case '\f' => builder.append("\\f")
      case '\n' => builder.append("\\n")
      case '\r' => builder.append("\\r")
      case '\t' => builder.append("\\t")
      case c if c < ' ' => builder.append(String.format(java.util.Locale.ROOT, "\\u%04x", Int.box(c.toInt)))
      case c => builder.append(c)
    }
    builder.toString()
  }

  private def printUsage(): Unit = {
    println(
      """Usage: DataGenerator [options]
        |
        |Options:
        |  --num-events N         Nombre d'événements de base (défaut: 300000)
        |  --num-users N          Nombre d'utilisateurs (défaut: max(1000, min(500000, num-events/6)))
        |  --num-products N       Nombre de produits synthétiques (défaut: 200)
        |  --output-dir PATH      Répertoire de sortie (défaut: data/raw)
        |  --seed N               Graine aléatoire (défaut: 42)
        |  --days N               Fenêtre temporelle en jours (défaut: 30)
        |  --end-date YYYY-MM-DD  Date de fin (défaut: aujourd'hui en UTC)
        |  --products-source PATH Catalogue JSON/JSONL/CSV optionnel
        |  --hero-product-id ID   Produit phare (défaut: p0001)
        |  --non-buyer-ratio R    Proportion de visiteurs sans achat (défaut: 0.2)
        |  --hash-salt SALT       Sel de pseudonymisation (ou OKIT_HASH_SALT)
        |  --help                 Affiche cette aide
        |""".stripMargin
    )
  }
}
