-- ms-paiement : Paiement, Facture
-- id_commande et id_utilisateur sont des identifiants d'autres microservices :
-- AUCUNE clé étrangère inter-service (même principe que ms-commande / ms-stock).

CREATE TABLE paiements (
    id_paiement         BIGSERIAL PRIMARY KEY,
    id_commande         BIGINT         NOT NULL,          -- id opaque renvoyé par ms-commande
    id_utilisateur      VARCHAR(64)    NOT NULL,          -- "sub" du JWT Keycloak (acheteur)
    montant_ttc         NUMERIC(10, 2) NOT NULL CHECK (montant_ttc >= 0),
    devise              VARCHAR(3)     NOT NULL DEFAULT 'EUR',
    statut              VARCHAR(20)    NOT NULL,
    id_transaction_psp  VARCHAR(100),                     -- PaymentIntent Stripe (pi_...), NULL tant que non réglé
    motif_echec         VARCHAR(255),                     -- raison du refus renvoyée par le PSP (402)
    montant_rembourse   NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (montant_rembourse >= 0),
    date_creation       TIMESTAMPTZ    NOT NULL DEFAULT now(),
    date_modification   TIMESTAMPTZ    NOT NULL DEFAULT now(),
    version             BIGINT         NOT NULL DEFAULT 0,
    CONSTRAINT ck_paiements_statut CHECK (statut IN
        ('EN_ATTENTE', 'ACCEPTE', 'REFUSE', 'REMBOURSE_PARTIEL', 'REMBOURSE')),
    CONSTRAINT ck_paiements_remboursement CHECK (montant_rembourse <= montant_ttc)
);

-- Garde-fou anti double-paiement : au plus un règlement encaissé par commande.
CREATE UNIQUE INDEX ux_paiements_commande_encaissee
    ON paiements (id_commande)
    WHERE statut IN ('ACCEPTE', 'REMBOURSE_PARTIEL', 'REMBOURSE');

CREATE INDEX ix_paiements_utilisateur  ON paiements (id_utilisateur, date_creation DESC);
CREATE INDEX ix_paiements_transaction  ON paiements (id_transaction_psp);

-- Numérotation lisible et continue des factures (format "FACLI-<annee>-<000001>").
CREATE SEQUENCE seq_numero_facture START 1;

CREATE TABLE factures (
    id_facture      BIGSERIAL PRIMARY KEY,
    numero          VARCHAR(40)    NOT NULL UNIQUE,       -- ex. "FACLI-2025-000001"
    id_paiement     BIGINT         NOT NULL UNIQUE
                    REFERENCES paiements (id_paiement) ON DELETE CASCADE,
    id_commande     BIGINT         NOT NULL,
    id_utilisateur  VARCHAR(64)    NOT NULL,
    montant_ttc     NUMERIC(10, 2) NOT NULL,
    devise          VARCHAR(3)     NOT NULL DEFAULT 'EUR',
    date_emission   TIMESTAMPTZ    NOT NULL DEFAULT now()
);

CREATE INDEX ix_factures_commande     ON factures (id_commande);
CREATE INDEX ix_factures_utilisateur  ON factures (id_utilisateur, date_emission DESC);
