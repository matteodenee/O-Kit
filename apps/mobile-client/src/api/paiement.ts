import { apiBaseUrl } from '../auth/config';
import type { AuthenticatedFetch } from '../auth/AuthProvider';

/** Réponse de POST /api/v1/payments/intents : de quoi afficher la PaymentSheet. */
export type Intention = {
  clientSecret: string;
  publishableKey: string;
};

/**
 * Crée l'intention de paiement pour une commande. L'app n'envoie QUE l'id de commande :
 * le montant est calculé côté serveur. Renvoie le client_secret + la clé publique Stripe.
 */
export async function creerIntention(
  authenticatedFetch: AuthenticatedFetch,
  idCommande: number
): Promise<Intention> {
  const response = await authenticatedFetch(`${apiBaseUrl}/api/v1/payments/intents`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idCommande }),
  });
  if (!response.ok) {
    let detail = `Le paiement est indisponible (${response.status}).`;
    try {
      const probleme = (await response.json()) as { detail?: string };
      if (probleme?.detail) detail = probleme.detail;
    } catch {
      // réponse sans Problem Details : on garde le message de repli
    }
    throw new Error(detail);
  }
  return response.json() as Promise<Intention>;
}
