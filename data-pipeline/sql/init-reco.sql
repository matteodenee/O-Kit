-- Initialisation de la base okit_reco et du rôle en lecture seule (Tâche 2).
--
-- Usage local :
--   read -rsp 'Mot de passe okit_reco_ro : ' RECO_DB_PASSWORD; echo
--   docker exec -i -e PGPASSWORD="$USER_DB_PASSWORD" o-kit-postgres-1 \
--     psql -U okit_user -d postgres -v ON_ERROR_STOP=1 \
--     -v reco_password="$RECO_DB_PASSWORD" -f - < sql/init-reco.sql
--
-- Le script est rejouable : la base, le rôle, les tables et les index ne sont
-- créés que s'ils n'existent pas. Le mot de passe du rôle est mis à jour à
-- chaque exécution depuis la variable psql reco_password.
--
-- Aucun mot de passe n'est stocké dans ce fichier ni dans le dépôt.

\set ON_ERROR_STOP on

\if :{?db_name}
\else
  \set db_name okit_reco
\endif

\if :{?ro_role}
\else
  \set ro_role okit_reco_ro
\endif

\if :{?reco_password}
  SELECT length(:'reco_password') > 0 AS reco_password_ok \gset
\else
  \set reco_password_ok f
\endif

\if :reco_password_ok
\else
  DO $$
  BEGIN
    RAISE EXCEPTION 'Variable reco_password manquante ou vide : passer -v reco_password=...';
  END
  $$;
\endif

-- ---------------------------------------------------------------------------
-- Rôle PostgreSQL en lecture seule
-- ---------------------------------------------------------------------------

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'ro_role', :'reco_password')
WHERE NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = :'ro_role'
) \gexec

SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'ro_role', :'reco_password')
\gexec

-- ---------------------------------------------------------------------------
-- Base logique
-- ---------------------------------------------------------------------------

SELECT format('CREATE DATABASE %I OWNER %I', :'db_name', current_user)
WHERE NOT EXISTS (
    SELECT 1 FROM pg_database WHERE datname = :'db_name'
) \gexec

\connect :db_name

-- ---------------------------------------------------------------------------
-- Tables finales
--
-- Types alignés sur le schéma Scala du pipeline :
--   StringType -> VARCHAR, IntegerType -> INTEGER, LongType -> BIGINT,
--   DoubleType -> DOUBLE PRECISION, TimestampType -> TIMESTAMPTZ.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS reco_user_profiles (
    user_id       VARCHAR(64)      PRIMARY KEY,
    segment       INTEGER          NOT NULL CHECK (segment BETWEEN 0 AND 3),
    recency_days  INTEGER          NOT NULL CHECK (recency_days >= 0),
    frequency     BIGINT           NOT NULL CHECK (frequency >= 0),
    monetary      DOUBLE PRECISION NOT NULL CHECK (monetary >= 0),
    updated_at    TIMESTAMPTZ      NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reco_user_profiles_segment
    ON reco_user_profiles (segment);

CREATE TABLE IF NOT EXISTS reco_item_similarities (
    source_product_id       VARCHAR(64)      NOT NULL,
    recommended_product_id  VARCHAR(64)      NOT NULL,
    segment                 INTEGER          NOT NULL CHECK (segment BETWEEN -1 AND 3),
    score                   DOUBLE PRECISION NOT NULL CHECK (score >= 0),
    "rank"                  INTEGER          NOT NULL CHECK ("rank" BETWEEN 1 AND 10),
    CONSTRAINT reco_item_similarities_pkey
        PRIMARY KEY (source_product_id, recommended_product_id, segment),
    CONSTRAINT reco_item_similarities_distinct
        CHECK (source_product_id <> recommended_product_id)
);

CREATE INDEX IF NOT EXISTS idx_reco_item_similarities_source_segment_rank
    ON reco_item_similarities (source_product_id, segment, "rank");

CREATE INDEX IF NOT EXISTS idx_reco_item_similarities_segment_rank
    ON reco_item_similarities (segment, "rank");

CREATE TABLE IF NOT EXISTS reco_segment_top_products (
    segment     INTEGER          NOT NULL CHECK (segment BETWEEN -1 AND 3),
    product_id  VARCHAR(64)      NOT NULL,
    score       DOUBLE PRECISION NOT NULL CHECK (score >= 0),
    "rank"      INTEGER          NOT NULL CHECK ("rank" BETWEEN 1 AND 10),
    CONSTRAINT reco_segment_top_products_pkey PRIMARY KEY (segment, product_id)
);

CREATE INDEX IF NOT EXISTS idx_reco_segment_top_products_segment_rank
    ON reco_segment_top_products (segment, "rank");

-- ---------------------------------------------------------------------------
-- Tables de staging utilisées par Spark
--
-- Spark écrit d'abord ici, puis publie vers les tables finales dans une
-- transaction TRUNCATE + INSERT. Aucune contrainte pour ne pas ralentir les
-- chargements JDBC.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS reco_user_profiles_staging (
    user_id       VARCHAR(64),
    segment       INTEGER,
    recency_days  INTEGER,
    frequency     BIGINT,
    monetary      DOUBLE PRECISION,
    updated_at    TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS reco_item_similarities_staging (
    source_product_id       VARCHAR(64),
    recommended_product_id  VARCHAR(64),
    segment                 INTEGER,
    score                   DOUBLE PRECISION,
    "rank"                  INTEGER
);

CREATE TABLE IF NOT EXISTS reco_segment_top_products_staging (
    segment     INTEGER,
    product_id  VARCHAR(64),
    score       DOUBLE PRECISION,
    "rank"      INTEGER
);

-- ---------------------------------------------------------------------------
-- Droits du rôle en lecture seule
--
-- SELECT uniquement sur les tables finales. Les tables de staging restent
-- inaccessibles au service.
-- ---------------------------------------------------------------------------

GRANT CONNECT ON DATABASE :"db_name" TO :"ro_role";
GRANT USAGE ON SCHEMA public TO :"ro_role";
GRANT SELECT ON TABLE
    reco_user_profiles,
    reco_item_similarities,
    reco_segment_top_products
TO :"ro_role";

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT ON TABLES TO :"ro_role";

\echo 'Base okit_reco initialisée : tables finales, staging et rôle lecture seule.'
