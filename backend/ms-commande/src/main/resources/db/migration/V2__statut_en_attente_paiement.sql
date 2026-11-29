-- Paiement asynchrone (webhook Stripe) : une commande validée attend le paiement
-- avant d'être confirmée. On ajoute le statut EN_ATTENTE_PAIEMENT à la contrainte.

ALTER TABLE commandes DROP CONSTRAINT ck_commandes_statut;

ALTER TABLE commandes ADD CONSTRAINT ck_commandes_statut CHECK (statut IN
    ('PANIER', 'EN_ATTENTE_PAIEMENT', 'CONFIRMEE', 'EN_PREPARATION', 'EXPEDIEE', 'LIVREE', 'ANNULEE'));
