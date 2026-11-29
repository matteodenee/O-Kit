import { apiBaseUrl } from '../auth/config';
import type { AuthenticatedFetch } from '../auth/AuthProvider';

export type StockStatusType = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

export type PriceSort = 'default' | 'prix_asc' | 'prix_desc';

export type CatalogueQueryOptions = {
  marque?: string | null;
  saison?: string | null;
  equipe?: string | null;
  tri?: PriceSort;
};

export type ProductSummary = {
  id: number;
  titre: string;
  prixHT: number;
  prixTTC: number;
  enStock: boolean;
  nomMarque: string | null;
  nomSaison: string | null;
  nomEquipe: string | null;
  statut: 'ACTIF' | 'DESACTIVE';
  /** Identifiants des tailles, utilisés pour interroger le stock réel. */
  varianteIds?: number[];
  photoUrl?: string | null;
};

export type ProductPage = {
  content: ProductSummary[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  isLast: boolean;
};

type ProductReference = {
  nom?: string;
  nomMarque?: string;
};

export class CatalogueApiError extends Error {
  constructor(public readonly status: number) {
    super(
        status === 401
            ? 'Ta session a expiré. Reconnecte-toi.'
            : `Le catalogue est temporairement indisponible (${status}).`
    );
  }
}

export async function getActiveProducts(
    authenticatedFetch: AuthenticatedFetch,
    options?: CatalogueQueryOptions
) {
  const params = new URLSearchParams();
  if (options?.marque) params.set('marque', options.marque);
  if (options?.saison) params.set('saison', options.saison);
  if (options?.equipe) params.set('club', options.equipe);
  if (options?.tri && options.tri !== 'default') params.set('tri', options.tri);

  const extraQuery = params.toString();
  const response = await authenticatedFetch(
      `${apiBaseUrl}/api/v1/products?statut=ACTIF&size=20${extraQuery ? `&${extraQuery}` : ''}`
  );

  if (!response.ok) {
    throw new CatalogueApiError(response.status);
  }

  return response.json() as Promise<ProductPage>;
}

/**
 * Map idProduit -> photoUrl, construite depuis le catalogue actif.
 * Les lignes de panier et les favoris ne portent pas la photo : on la retrouve ici.
 */
export async function getProductPhotos(authenticatedFetch: AuthenticatedFetch): Promise<Record<number, string>> {
  try {
    const page = await getActiveProducts(authenticatedFetch);
    const photos: Record<number, string> = {};
    for (const product of page.content) {
      const url = product.photoUrl?.trim();
      if (url) photos[product.id] = url;
    }
    return photos;
  } catch {
    return {};
  }
}

export type Taille = 'XXS' | 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'XXXL';
export const ORDRE_TAILLES: Taille[] = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];

export type ProductDetail = {
  id: number;
  titre: string;
  description: string | null;
  prixDeBaseHT: number;
  prixTTC: number;
  prixApresPromotionTTC: number | null;
  couleursPrincipales: string | null;
  estFlocable: boolean | null;
  enStock: boolean;
  statut: 'ACTIF' | 'DESACTIVE';
  marque: ProductReference | null;
  saison: ProductReference | null;
  equipe: ProductReference | null;
  tauxTva: number;
  variantes: { id: number; taille: Taille }[];
  /** Fourni par ms-catalogue quand une photo existe ; sinon on affiche un visuel de repli. */
  photoUrl?: string | null;
};

export async function getProduct(authenticatedFetch: AuthenticatedFetch, id: number) {
  const response = await authenticatedFetch(`${apiBaseUrl}/api/v1/products/${id}`);
  if (!response.ok) {
    throw response.status === 404
        ? new Error('Ce maillot est introuvable.')
        : new CatalogueApiError(response.status);
  }
  return response.json() as Promise<ProductDetail>;
}

export type VariantStockStatus = {
  variantId: number;
  status: StockStatusType;
  availableQuantity?: number;
};

export async function getProductById(
    authenticatedFetch: AuthenticatedFetch,
    productId: number
): Promise<ProductDetail | null> {
  const response = await authenticatedFetch(
      `${apiBaseUrl}/api/v1/products/${encodeURIComponent(productId)}`
  );

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new CatalogueApiError(response.status);
  }

  return response.json() as Promise<ProductDetail>;
}