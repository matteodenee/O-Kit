import type { CatalogueRequest } from './catalogue.js';

/** Miroir de StatutPaiement côté ms-paiement. */
export type StatutPaiement = 'CREE' | 'REUSSI' | 'ECHOUE' | 'REMBOURSE';

export type Paiement = {
    idPaiement: number;
    idCommande: number;
    idUtilisateur: string;
    montantCentimes: number;
    devise: string;
    statut: StatutPaiement;
    paymentIntentId: string | null;
    montantRembourseCentimes: number;
    dateCreation: string;
};

export type Facture = {
    numero: string;
    idCommande: number;
    idUtilisateur: string;
    montantTtc: number;
    devise: string;
    paymentIntentId: string;
    dateEmission: string;
};

export const libelleStatutPaiement: Record<StatutPaiement, string> = {
    CREE: 'En attente',
    REUSSI: 'Payé',
    ECHOUE: 'Échoué',
    REMBOURSE: 'Remboursé',
};

const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

/** Centimes -> "49,90 €". */
export function formatCentimes(centimes: number) {
    return euros.format(centimes / 100);
}

async function problem(response: Response) {
    try {
        const p = (await response.json()) as { detail?: string };
        return new Error(p.detail ?? `Erreur HTTP ${response.status}`);
    } catch {
        return new Error(`Erreur HTTP ${response.status}`);
    }
}

async function json<T>(response: Response): Promise<T> {
    if (!response.ok) throw await problem(response);
    return response.json() as Promise<T>;
}

/** Tous les paiements (vue vendeur). */
export async function listerPaiements(request: CatalogueRequest) {
    return json<Paiement[]>(await request('/api/v1/seller/paiements'));
}

/** Facture d'une commande. */
export async function getFacture(request: CatalogueRequest, idCommande: number) {
    return json<Facture>(await request(`/api/v1/invoices/${idCommande}`));
}

/** Remboursement (total ou partiel), montant en euros. */
export async function rembourser(request: CatalogueRequest, idTransaction: string, montantEuros: number) {
    const response = await request('/api/v1/payments/refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idTransaction, montantTtc: montantEuros }),
    });
    if (!response.ok) throw await problem(response);
}
