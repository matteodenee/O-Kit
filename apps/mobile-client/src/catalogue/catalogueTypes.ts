import type { CatalogueFilters } from '../api/catalogue';

export type CatalogueCategory = 'ALL' | 'CLUB' | 'SELECTION';
export type CatalogueSort = 'relevance' | 'price_asc' | 'price_desc';

export type CatalogueFilterState = {
  category: CatalogueCategory;
  teamName: string | null;
  teamType: 'CLUB' | 'SELECTION' | null;
  brand: string | null;
  season: string | null;
  minPrice: string;
  maxPrice: string;
  inStockOnly: boolean;
};

export const EMPTY_FILTERS: CatalogueFilterState = {
  category: 'ALL',
  teamName: null,
  teamType: null,
  brand: null,
  season: null,
  minPrice: '',
  maxPrice: '',
  inStockOnly: false,
};

export const EMPTY_REFERENCES: CatalogueFilters = { marques: [], saisons: [], equipes: [], tauxTva: [] };

export function countActiveFilters(filters: CatalogueFilterState): number {
  return (
    (filters.category !== 'ALL' ? 1 : 0) +
    (filters.teamName ? 1 : 0) +
    (filters.brand ? 1 : 0) +
    (filters.season ? 1 : 0) +
    (filters.minPrice.trim() ? 1 : 0) +
    (filters.maxPrice.trim() ? 1 : 0) +
    (filters.inStockOnly ? 1 : 0)
  );
}
