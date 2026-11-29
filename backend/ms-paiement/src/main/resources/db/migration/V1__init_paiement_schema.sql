-- ms-paiement : Paiement, EvenementStripe, Facture
-- id_commande et id_utilisateur sont des identifiants d'autres microservices :
-- AUCUNE clé étrangère inter-service (même principe que ms-commande / ms-stock).
-- Montants stockés en ENTIERS DE CENTIMES (comme Stripe) pour éviter les flottants.

CREATE TABLE paiements (
    id_paiement                 BIGSERIAL PRIMARY KEY,
    id_commande                 BIGINT       NOT NULL,       -- id opaque renvoyé par ms-commande
    id_utilisateur              VARCHAR(64)  NOT NULL,       -- "sub" du JWT Keycloak (acheteur)
    stripe_payment_intent_id    VARCHAR(100) UNIQUE,         -- "pi_...", renseigné dès la création de l'intention
    montant_centimes            BIGINT       NOT NULL CHECK (montant_centimes >= 0),
    devise                      VARCHAR(3)   NOT NULL DEFAULT 'EUR',
    statut                      VARCHAR(20)  NOT NULL,       -- CREE -> REUSSI | ECHOUE ; REUSSI -> REMBOURSE
    motif_echec                 VARCHAR(255),                -- raison d'échec renvoyée par Stripe
    montant_rembourse_centimes  BIGINT       NOT NULL DEFAULT 0 CHECK (montant_rembourse_centimes >= 0),
    date_creation               TIMESTAMPTZ  NOT NULL DEFAULT now(),
    date_modification           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    version                     BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT ck_paiements_statut CHECK (statut IN ('CREE', 'REUSSI', 'ECHOUE', 'REMBOURSE')),
    CONSTRAINT ck_paiements_remboursement CHECK (montant_rembourse_centimes <= montant_centimes)
);

-- Au plus une intention active par commande (tout sauf ECHOUE) : idempotence de /intents.
CREATE UNIQUE INDEX ux_paiements_commande_active
    ON paiements (id_commande) WHERE statut <> 'ECHOUE';
CREATE INDEX ix_paiements_utilisateur ON paiements (id_utilisateur, date_creation DESC);

-- Déduplication des webhooks Stripe : un événement déjà vu (evt_...) est ignoré.
CREATE TABLE evenements_stripe (
    event_id    VARCHAR(100) PRIMARY KEY,   -- "evt_..." fourni par Stripe
    type        VARCHAR(80)  NOT NULL,      -- ex. payment_intent.succeeded
    recu_le     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Numérotation lisible et continue des factures (format "FACLI-<annee>-<000001>").
CREATE SEQUENCE seq_numero_facture START 1;

CREATE TABLE factures (
    id_facture      BIGSERIAL PRIMARY KEY,
    numero          VARCHAR(40)    NOT NULL UNIQUE,       -- ex. "FACLI-2025-000001"
    id_paiement     BIGINT         NOT NULL UNIQUE
                    REFERENCES paiements (id_paiement) ON DELETE CASCADE,
    id_commande     BIGINT         NOT NULL,
    id_utilisateur  VARCHAR(64)    NOT NULL,
    montant_ttc     NUMERIC(10, 2) NOT NULL,              -- en euros, lisible (converti depuis les centimes)
    devise          VARCHAR(3)     NOT NULL DEFAULT 'EUR',
    date_emission   TIMESTAMPTZ    NOT NULL DEFAULT now()
);

CREATE INDEX ix_factures_commande     ON factures (id_commande);
CREATE INDEX ix_factures_utilisateur  ON factures (id_utilisateur, date_emission DESC);
