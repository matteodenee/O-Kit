import { useCallback, useEffect, useMemo, useState } from 'react';
import { Feather } from '@expo/vector-icons';
import { type Href, Redirect, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getActiveProducts, PriceSort, ProductSummary } from '../api/catalogue';
import { aggregateProductStockLevel, getStockStatusMap, ProductStockLevel } from '../api/stock';
import { addWishlistProduct, listWishlist, removeWishlistProduct, WishlistApiError } from '../api/wishlist';
import { useAuth } from '../auth/AuthProvider';
import { couleurs } from '../commande/ui';
import { ProductCard } from '../components/ProductCard';
import { TabBar } from '../components/TabBar';
import { ThemeToggle } from '../components/ThemeToggle';
import { useBadges } from '../state/BadgesProvider';

type CatalogueState = 'loading' | 'ready' | 'error';

const PRICE_SORT_OPTIONS: { label: string; value: PriceSort }[] = [
  { label: 'Populaire', value: 'default' },
  { label: 'Prix croissant', value: 'prix_asc' },
  { label: 'Prix décroissant', value: 'prix_desc' },
];

function uniqueSorted(values: (string | null | undefined)[]): string[] {
  return Array.from(
    new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value))),
  ).sort((a, b) => a.localeCompare(b, 'fr'));
}

export default function CatalogueScreen() {
  const router = useRouter();
  const { accessToken, authenticatedFetch, isReady, logout } = useAuth();
  const { setWishlistCount } = useBadges();
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [stockLevels, setStockLevels] = useState<Record<number, ProductStockLevel>>({});
  const [state, setState] = useState<CatalogueState>('loading');
  const [message, setMessage] = useState<string | null>(null);
  const [favoriteProductIds, setFavoriteProductIds] = useState<Set<number>>(new Set());
  const [pendingProductIds, setPendingProductIds] = useState<Set<number>>(new Set());
  const [selectedBrand, setSelectedBrand] = useState<string | null>(null);
  const [selectedSeason, setSelectedSeason] = useState<string | null>(null);
  const [selectedTeam, setSelectedTeam] = useState<string | null>(null);
  const [priceSort, setPriceSort] = useState<PriceSort>('default');
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

  const loadFavoriteProductIds = useCallback(async () => {
    try {
      const wishlist = await listWishlist(authenticatedFetch);
      return new Set(wishlist.map((item) => item.productId));
    } catch (wishlistError: unknown) {
      if (wishlistError instanceof WishlistApiError && wishlistError.status === 409) {
        return new Set<number>();
      }
      throw wishlistError;
    }
  }, [authenticatedFetch]);

  // Le stock réel vit dans ms-stock : on agrège les statuts de toutes les tailles en un appel.
  const loadStockLevels = useCallback(
    async (page: ProductSummary[]) => {
      const varianteIds = page.flatMap((product) => product.varianteIds ?? []);
      if (varianteIds.length === 0) return {};
      try {
        const statuses = await getStockStatusMap(authenticatedFetch, varianteIds);
        const levels: Record<number, ProductStockLevel> = {};
        for (const product of page) {
          const ids = product.varianteIds ?? [];
          levels[product.id] =
            ids.length === 0
              ? product.enStock
                ? 'IN_STOCK'
                : 'OUT_OF_STOCK'
              : aggregateProductStockLevel(ids, statuses);
        }
        return levels;
      } catch {
        return {};
      }
    },
    [authenticatedFetch],
  );

  const fetchCatalogue = useCallback(async () => {
    const [page, wishlist] = await Promise.all([getActiveProducts(authenticatedFetch), loadFavoriteProductIds()]);
    const levels = await loadStockLevels(page.content);
    return { page, wishlist, levels };
  }, [authenticatedFetch, loadFavoriteProductIds, loadStockLevels]);

  const loadProducts = useCallback(async () => {
    setState('loading');
    setMessage(null);
    try {
      const { page, wishlist, levels } = await fetchCatalogue();
      setProducts(page.content);
      setFavoriteProductIds(wishlist);
      setStockLevels(levels);
      setFailedImages({});
      setState('ready');
    } catch (catalogueError: unknown) {
      setState('error');
      setMessage(catalogueError instanceof Error ? catalogueError.message : 'Le catalogue est temporairement indisponible.');
    }
  }, [fetchCatalogue]);

  const toggleFavorite = useCallback(
    async (productId: number) => {
      if (pendingProductIds.has(productId)) return;
      const wasFavorite = favoriteProductIds.has(productId);
      setPendingProductIds((current) => new Set(current).add(productId));
      setMessage(null);
      try {
        if (wasFavorite) {
          await removeWishlistProduct(authenticatedFetch, productId);
        } else {
          await addWishlistProduct(authenticatedFetch, productId);
        }
        setFavoriteProductIds((current) => {
          const updated = new Set(current);
          if (wasFavorite) updated.delete(productId);
          else updated.add(productId);
          return updated;
        });
        setWishlistCount((c) => (wasFavorite ? Math.max(0, c - 1) : c + 1));
      } catch (wishlistError: unknown) {
        setMessage(
          wishlistError instanceof WishlistApiError && wishlistError.status === 409
            ? 'Complète ton profil avant d’ajouter des favoris.'
            : wishlistError instanceof Error
              ? wishlistError.message
              : 'La wishlist est temporairement indisponible.',
        );
      } finally {
        setPendingProductIds((current) => {
          const updated = new Set(current);
          updated.delete(productId);
          return updated;
        });
      }
    },
    [authenticatedFetch, favoriteProductIds, pendingProductIds, setWishlistCount],
  );

  useEffect(() => {
    if (!isReady || !accessToken) return;
    let active = true;
    fetchCatalogue()
      .then(({ page, wishlist, levels }) => {
        if (!active) return;
        setProducts(page.content);
        setFavoriteProductIds(wishlist);
        setStockLevels(levels);
        setFailedImages({});
        setState('ready');
      })
      .catch((catalogueError: unknown) => {
        if (!active) return;
        setState('error');
        setMessage(catalogueError instanceof Error ? catalogueError.message : 'Le catalogue est temporairement indisponible.');
      });
    return () => {
      active = false;
    };
  }, [accessToken, fetchCatalogue, isReady]);

  const seasons = useMemo(() => uniqueSorted(products.map((p) => p.nomSaison)), [products]);
  const brands = useMemo(() => uniqueSorted(products.map((p) => p.nomMarque)), [products]);
  const teams = useMemo(() => uniqueSorted(products.map((p) => p.nomEquipe)), [products]);

  const activeFiltersCount =
    (selectedBrand !== null ? 1 : 0) + (selectedSeason !== null ? 1 : 0) + (priceSort !== 'default' ? 1 : 0);

  const resetFilters = useCallback(() => {
    setSelectedBrand(null);
    setSelectedSeason(null);
    setPriceSort('default');
  }, []);

  const displayedProducts = useMemo(() => {
    const filtered = products.filter((product) => {
      if (selectedBrand && product.nomMarque !== selectedBrand) return false;
      if (selectedSeason && product.nomSaison !== selectedSeason) return false;
      if (selectedTeam && product.nomEquipe !== selectedTeam) return false;
      return true;
    });
    if (priceSort === 'prix_asc') return [...filtered].sort((a, b) => Number(a.prixTTC) - Number(b.prixTTC));
    if (priceSort === 'prix_desc') return [...filtered].sort((a, b) => Number(b.prixTTC) - Number(a.prixTTC));
    return filtered;
  }, [priceSort, products, selectedBrand, selectedSeason, selectedTeam]);

  if (!isReady) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={couleurs.accent} size="large" />
      </View>
    );
  }
  if (!accessToken) return <Redirect href="/" />;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topbar}>
          <View style={styles.brandRow}>
            <Text style={styles.brand}>O’KIT</Text>
            <View style={styles.brandPill}>
              <Text style={styles.brandPillText}>FOOTBALL</Text>
            </View>
          </View>
          <View style={styles.topbarRight}>
            <ThemeToggle />
            <Pressable accessibilityRole="button" accessibilityLabel="Se déconnecter" onPress={() => void logout()} style={styles.iconBtn}>
              <Feather name="log-out" size={18} color={couleurs.texte} />
            </Pressable>
          </View>
        </View>

        <Pressable accessibilityRole="button" style={styles.search} onPress={() => router.navigate('/recherche' as Href)}>
          <Feather name="search" size={18} color={couleurs.attenue} />
          <Text style={styles.searchPlaceholder}>Rechercher un maillot de foot, club, pays…</Text>
        </Pressable>

        <Text style={styles.sectionEyebrow}>MAILLOTS DE FOOTBALL</Text>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
          <CategoryPill label="Tous les maillots" active={selectedTeam === null} onPress={() => setSelectedTeam(null)} />
          {teams.map((team) => (
            <CategoryPill
              key={team}
              label={team}
              active={selectedTeam === team}
              onPress={() => setSelectedTeam(selectedTeam === team ? null : team)}
            />
          ))}
        </ScrollView>

        <View style={styles.filtersRow}>
          <Pressable accessibilityRole="button" style={styles.filtersBtn} onPress={() => setFiltersExpanded((v) => !v)}>
            <Feather name="sliders" size={14} color={couleurs.encre} />
            <Text style={styles.filtersBtnText}>Filtres{activeFiltersCount ? ` · ${activeFiltersCount}` : ''}</Text>
          </Pressable>
          <Text style={styles.count}>
            {displayedProducts.length} article{displayedProducts.length > 1 ? 's' : ''}
          </Text>
        </View>

        {filtersExpanded ? (
          <View style={styles.filterPanel}>
            <FilterGroup
              label="Marque"
              values={brands}
              selected={selectedBrand}
              onSelect={(v) => setSelectedBrand(v)}
              allLabel="Toutes"
            />
            <FilterGroup
              label="Saison"
              values={seasons}
              selected={selectedSeason}
              onSelect={(v) => setSelectedSeason(v)}
              allLabel="Toutes"
            />
            <Text style={styles.filterLabel}>Tri</Text>
            <View style={styles.chipsWrap}>
              {PRICE_SORT_OPTIONS.map((option) => (
                <Chip
                  key={option.value}
                  label={option.label}
                  active={priceSort === option.value}
                  onPress={() => setPriceSort(option.value)}
                />
              ))}
            </View>
            {activeFiltersCount > 0 ? (
              <Pressable accessibilityRole="button" onPress={resetFilters} style={styles.resetBtn}>
                <Text style={styles.resetText}>Réinitialiser</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {message ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{message}</Text>
          </View>
        ) : null}

        {state === 'loading' ? (
          <View style={styles.statePanel}>
            <ActivityIndicator color={couleurs.accent} />
            <Text style={styles.stateText}>Chargement du catalogue…</Text>
          </View>
        ) : null}

        {state === 'error' ? (
          <View style={styles.statePanel}>
            <Text style={styles.stateText}>{message}</Text>
            <Pressable accessibilityRole="button" onPress={() => void loadProducts()} style={styles.retryBtn}>
              <Text style={styles.retryText}>Réessayer</Text>
            </Pressable>
          </View>
        ) : null}

        {state === 'ready' && displayedProducts.length === 0 ? (
          <View style={styles.statePanel}>
            <Text style={styles.stateTitle}>Aucun maillot</Text>
            <Text style={styles.stateText}>Aucun produit ne correspond pour le moment.</Text>
          </View>
        ) : null}

        {state === 'ready' && displayedProducts.length > 0 ? (
          <View style={styles.grid}>
            {displayedProducts.map((product) => (
              <View key={product.id} style={styles.gridItem}>
                <ProductCard
                  product={product}
                  favorite={favoriteProductIds.has(product.id)}
                  pending={pendingProductIds.has(product.id)}
                  onToggleFavorite={() => void toggleFavorite(product.id)}
                  stockLevel={stockLevels[product.id] ?? (product.enStock ? 'IN_STOCK' : 'OUT_OF_STOCK')}
                  imageFailed={failedImages[product.id]}
                  onImageError={() => setFailedImages((current) => ({ ...current, [product.id]: true }))}
                />
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <TabBar />
    </View>
  );
}

function CategoryPill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.catPill, active && styles.catPillActive]}>
      <Text style={[styles.catPillText, active && styles.catPillTextActive]}>{label}</Text>
    </Pressable>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function FilterGroup({
  label,
  values,
  selected,
  onSelect,
  allLabel,
}: {
  label: string;
  values: string[];
  selected: string | null;
  onSelect: (value: string | null) => void;
  allLabel: string;
}) {
  if (values.length === 0) return null;
  return (
    <View style={styles.filterGroup}>
      <Text style={styles.filterLabel}>{label}</Text>
      <View style={styles.chipsWrap}>
        <Chip label={allLabel} active={selected === null} onPress={() => onSelect(null)} />
        {values.map((value) => (
          <Chip key={value} label={value} active={selected === value} onPress={() => onSelect(selected === value ? null : value)} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: couleurs.fond },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: couleurs.fond },
  content: { padding: 16, gap: 14, paddingBottom: 24 },
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topbarRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brand: { color: couleurs.accent, fontSize: 24, fontWeight: '900', letterSpacing: 0.5 },
  brandPill: { backgroundColor: couleurs.inputFond, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  brandPillText: { color: couleurs.attenue, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, backgroundColor: couleurs.inputFond, alignItems: 'center', justifyContent: 'center' },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: couleurs.inputFond,
    borderRadius: 14, borderWidth: 1, borderColor: couleurs.bordure, paddingHorizontal: 14, minHeight: 50,
  },
  searchPlaceholder: { color: couleurs.attenue, fontSize: 14 },
  sectionEyebrow: { color: couleurs.attenue, fontSize: 11, fontWeight: '900', letterSpacing: 1.2, marginTop: 2 },
  pillsRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  catPill: { backgroundColor: couleurs.inputFond, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, borderWidth: 1, borderColor: couleurs.bordure },
  catPillActive: { backgroundColor: couleurs.accent, borderColor: couleurs.accent },
  catPillText: { color: couleurs.texte, fontSize: 13, fontWeight: '800' },
  catPillTextActive: { color: couleurs.accentTexte },
  filtersRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  filtersBtn: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: couleurs.inputFond, borderRadius: 10, borderWidth: 1, borderColor: couleurs.bordure, paddingHorizontal: 13, paddingVertical: 9 },
  filtersBtnText: { color: couleurs.encre, fontSize: 13, fontWeight: '800' },
  count: { color: couleurs.attenue, fontSize: 13, fontWeight: '700' },
  filterPanel: { backgroundColor: couleurs.carte, borderRadius: 14, borderWidth: 1, borderColor: couleurs.bordure, padding: 14, gap: 10 },
  filterGroup: { gap: 8 },
  filterLabel: { color: couleurs.attenue, fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.8 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: couleurs.inputFond, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8, borderWidth: 1, borderColor: couleurs.bordure },
  chipActive: { backgroundColor: couleurs.accent, borderColor: couleurs.accent },
  chipText: { color: couleurs.texte, fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: couleurs.accentTexte },
  resetBtn: { alignSelf: 'flex-start', paddingVertical: 4 },
  resetText: { color: couleurs.accent, fontSize: 13, fontWeight: '800', textDecorationLine: 'underline' },
  notice: { backgroundColor: couleurs.dangerFond, borderRadius: 12, padding: 14 },
  noticeText: { color: couleurs.erreurTexte, fontSize: 13, lineHeight: 19 },
  statePanel: { backgroundColor: couleurs.carte, borderRadius: 16, borderWidth: 1, borderColor: couleurs.bordure, padding: 24, alignItems: 'center', gap: 12 },
  stateTitle: { color: couleurs.encre, fontSize: 18, fontWeight: '800' },
  stateText: { color: couleurs.attenue, fontSize: 14, textAlign: 'center' },
  retryBtn: { backgroundColor: couleurs.accent, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12 },
  retryText: { color: couleurs.accentTexte, fontSize: 14, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  gridItem: { width: '48%' },
});
