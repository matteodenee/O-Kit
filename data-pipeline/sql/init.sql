-- Initialisation de la base analytique O-Kit.
--
-- Usage :
--   psql -h localhost -U okit_user -d postgres \
--        -v db_name=okit_analytics -f sql/init.sql
--
-- Le script est idempotent : la base, les tables et les index peuvent être
-- recréés sans perte des données déjà présentes dans les tables cibles.

\if :{?db_name}
\else
  \set db_name okit_analytics
\endif

SELECT format('CREATE DATABASE %I OWNER %I', :'db_name', current_user)
WHERE NOT EXISTS (
    SELECT 1 FROM pg_database WHERE datname = :'db_name'
) \gexec

\connect :db_name

-- ---------------------------------------------------------------------------
-- Tables cibles
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS reco_user_profiles (
    user_id       VARCHAR(64) PRIMARY KEY,
    segment       SMALLINT    NOT NULL CHECK (segment BETWEEN 0 AND 3),
    recency_days  INTEGER     NOT NULL CHECK (recency_days >= 0),
    frequency     BIGINT      NOT NULL CHECK (frequency >= 0),
    monetary      NUMERIC(14, 2) NOT NULL CHECK (monetary >= 0),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reco_user_profiles_segment
    ON reco_user_profiles (segment);

CREATE TABLE IF NOT EXISTS reco_item_similarities (
    source_product_id       VARCHAR(64) NOT NULL,
    recommended_product_id  VARCHAR(64) NOT NULL,
    segment                 SMALLINT    NOT NULL CHECK (segment BETWEEN -1 AND 3),
    score                   DOUBLE PRECISION NOT NULL CHECK (score >= 0),
    "rank"                  SMALLINT    NOT NULL CHECK ("rank" BETWEEN 1 AND 10),
    PRIMARY KEY (source_product_id, recommended_product_id, segment),
    CHECK (source_product_id <> recommended_product_id)
);

CREATE INDEX IF NOT EXISTS idx_reco_item_similarities_segment_source
    ON reco_item_similarities (segment, source_product_id, "rank");

CREATE TABLE IF NOT EXISTS reco_segment_top_products (
    segment     SMALLINT    NOT NULL CHECK (segment BETWEEN -1 AND 3),
    product_id  VARCHAR(64) NOT NULL,
    score       DOUBLE PRECISION NOT NULL CHECK (score >= 0),
    "rank"      SMALLINT    NOT NULL CHECK ("rank" BETWEEN 1 AND 10),
    PRIMARY KEY (segment, product_id)
);

CREATE INDEX IF NOT EXISTS idx_reco_segment_top_products_rank
    ON reco_segment_top_products (segment, "rank");

-- ---------------------------------------------------------------------------
-- Tables de staging
--
-- Spark écrit d'abord ici en mode append. La publication vers les tables
-- cibles se fait ensuite dans une transaction TRUNCATE + INSERT INTO.
-- Aucune contrainte n'est posée sur le staging pour ne pas ralentir les
-- chargements JDBC.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS reco_user_profiles_staging (
    user_id       VARCHAR(64),
    segment       SMALLINT,
    recency_days  INTEGER,
    frequency     BIGINT,
    monetary      NUMERIC(14, 2),
    updated_at    TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS reco_item_similarities_staging (
    source_product_id       VARCHAR(64),
    recommended_product_id  VARCHAR(64),
    segment                 SMALLINT,
    score                   DOUBLE PRECISION,
    "rank"                  SMALLINT
);

CREATE TABLE IF NOT EXISTS reco_segment_top_products_staging (
    segment     SMALLINT,
    product_id  VARCHAR(64),
    score       DOUBLE PRECISION,
    "rank"      SMALLINT
);
