import type { AuthenticatedFetch } from '../auth/AuthProvider';
import { apiBaseUrl } from '../auth/config';

export type RecommendationStrategy = 'generic_item' | 'segment_fallback';

export type RecommendationItem = {
  productId: string;
  score: number;
  rank: number;
};

export type RecommendationResponse = {
  productId: string;
  strategy: RecommendationStrategy;
  recommendations: RecommendationItem[];
};

/**
 * Recommandations génériques du produit courant. Aucun identifiant
 * utilisateur n'est transmis : le service ne connaît que le produit.
 */
export async function getRecommendations(
    authenticatedFetch: AuthenticatedFetch,
    productId: number,
    limit = 6
): Promise<RecommendationResponse> {
  const response = await authenticatedFetch(
      `${apiBaseUrl}/api/v1/recommendations?productId=${encodeURIComponent(productId)}&limit=${limit}`
  );

  if (!response.ok) {
    throw new Error(`Recommandations indisponibles (${response.status}).`);
  }

  return response.json() as Promise<RecommendationResponse>;
}
