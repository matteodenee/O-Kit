import { Feather } from '@expo/vector-icons';
import { type Href, Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CatalogueFilters, getAllActiveProducts, getCatalogueFilters, ProductSummary } from '../api/catalogue';
import { aggregateProductStockLevel, getStockStatusMap, ProductStockLevel } from '../api/stock';
import { addWishlistProduct, listWishlist, removeWishlistProduct, WishlistApiError } from '../api/wishlist';
import { useAuth } from '../auth/AuthProvider';
import { CatalogueFilterModal } from '../catalogue/CatalogueFilterModal';
import { CatalogueFilterState, CatalogueSort, countActiveFilters, EMPTY_FILTERS, EMPTY_REFERENCES } from '../catalogue/catalogueTypes';
import { couleurs } from '../commande/ui';
import { ProductCard } from '../components/ProductCard';
import { TabBar } from '../components/TabBar';
import { ThemeToggle } from '../components/ThemeToggle';
import { useBadges } from '../state/BadgesProvider';

type CatalogueState = 'loading' | 'ready' | 'error';

const SORT_OPTIONS: { label: string; value: CatalogueSort }[] = [
  { label: 'Pertinence', value: 'relevance' },
  { label: 'Prix croissant', value: 'price_asc' },
  { label: 'Prix décroissant', value: 'price_desc' },
];

function normalize(value: string | null | undefined): string {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').trim();
}

function parsePrice(value: string): number | null {
  const parsed = Number(value.replace(',', '.'));
  return value.trim() && Number.isFinite(parsed) ? parsed : null;
}

export default function CatalogueScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { accessToken, authenticatedFetch, isReady, logout } = useAuth();
  const { cartCount, setWishlistCount } = useBadges();
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [references, setReferences] = useState<CatalogueFilters>(EMPTY_REFERENCES);
  const [stockLevels, setStockLevels] = useState<Record<number, ProductStockLevel>>({});
  const [state, setState] = useState<CatalogueState>('loading');
  const [message, setMessage] = useState<string | null>(null);
  const [favoriteProductIds, setFavoriteProductIds] = useState<Set<number>>(new Set());
  const [pendingProductIds, setPendingProductIds] = useState<Set<number>>(new Set());
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<CatalogueFilterState>({ ...EMPTY_FILTERS });
  const [draftFilters, setDraftFilters] = useState<CatalogueFilterState>({ ...EMPTY_FILTERS });
  const [sort, setSort] = useState<CatalogueSort>('relevance');
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [sortVisible, setSortVisible] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);

  const loadFavoriteProductIds = useCallback(async () => {
    try {
      const wishlist = await listWishlist(authenticatedFetch);
      return new Set(wishlist.map((item) => item.productId));
    } catch (wishlistError: unknown) {
      if (wishlistError instanceof WishlistApiError && wishlistError.status === 409) return new Set<number>();
      throw wishlistError;
    }
  }, [authenticatedFetch]);

  const loadStockLevels = useCallback(async (page: ProductSummary[]) => {
    const varianteIds = page.flatMap((product) => product.varianteIds ?? []);
    if (varianteIds.length === 0) return {};
    try {
      const statuses = await getStockStatusMap(authenticatedFetch, varianteIds);
      return Object.fromEntries(page.map((product) => {
        const ids = product.varianteIds ?? [];
        const level = ids.length === 0 ? (product.enStock ? 'IN_STOCK' : 'OUT_OF_STOCK') : aggregateProductStockLevel(ids, statuses);
        return [product.id, level];
      }));
    } catch {
      return {};
    }
  }, [authenticatedFetch]);

  const fetchCatalogue = useCallback(async () => {
    const [loadedProducts, loadedReferences, wishlist] = await Promise.all([
      getAllActiveProducts(authenticatedFetch),
      getCatalogueFilters(authenticatedFetch),
      loadFavoriteProductIds(),
    ]);
    const levels = await loadStockLevels(loadedProducts);
    return { loadedProducts, loadedReferences, wishlist, levels };
  }, [authenticatedFetch, loadFavoriteProductIds, loadStockLevels]);

  const loadProducts = useCallback(async () => {
    setState('loading');
    setMessage(null);
    try {
      const { loadedProducts, loadedReferences, wishlist, levels } = await fetchCatalogue();
      setProducts(loadedProducts);
      setReferences(loadedReferences);
      setFavoriteProductIds(wishlist);
      setStockLevels(levels);
      setFailedImages({});
      setState('ready');
    } catch (catalogueError: unknown) {
      setState('error');
      setMessage(catalogueError instanceof Error ? catalogueError.message : 'Le catalogue est temporairement indisponible.');
    }
  }, [fetchCatalogue]);

  useEffect(() => {
    if (!isReady || !accessToken) return;
    let active = true;
    fetchCatalogue()
      .then(({ loadedProducts, loadedReferences, wishlist, levels }) => {
        if (!active) return;
        setProducts(loadedProducts);
        setReferences(loadedReferences);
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
    return () => { active = false; };
  }, [accessToken, fetchCatalogue, isReady]);

  const toggleFavorite = useCallback(async (productId: number) => {
    if (pendingProductIds.has(productId)) return;
    const wasFavorite = favoriteProductIds.has(productId);
    setPendingProductIds((current) => new Set(current).add(productId));
    setMessage(null);
    try {
      if (wasFavorite) await removeWishlistProduct(authenticatedFetch, productId);
      else await addWishlistProduct(authenticatedFetch, productId);
      setFavoriteProductIds((current) => {
        const updated = new Set(current);
        if (wasFavorite) updated.delete(productId);
        else updated.add(productId);
        return updated;
      });
      setWishlistCount((count) => wasFavorite ? Math.max(0, count - 1) : count + 1);
    } catch (wishlistError: unknown) {
      setMessage(wishlistError instanceof WishlistApiError && wishlistError.status === 409
        ? 'Complète ton profil avant d’ajouter des favoris.'
        : wishlistError instanceof Error ? wishlistError.message : 'La wishlist est temporairement indisponible.');
    } finally {
      setPendingProductIds((current) => {
        const updated = new Set(current);
        updated.delete(productId);
        return updated;
      });
    }
  }, [authenticatedFetch, favoriteProductIds, pendingProductIds, setWishlistCount]);

  const teamTypes = useMemo(() => new Map(references.equipes.map((team) => [normalize(team.nom), team.type])), [references.equipes]);
  const displayedProducts = useMemo(() => {
    const query = normalize(search);
    const minPrice = parsePrice(filters.minPrice);
    const maxPrice = parsePrice(filters.maxPrice);
    const filtered = products.filter((product) => {
      const productTeamType = teamTypes.get(normalize(product.nomEquipe));
      if (filters.category === 'CLUB' && productTeamType !== 'CLUB') return false;
      if (filters.category === 'SELECTION' && productTeamType !== 'SELECTION') return false;
      if (filters.teamName && product.nomEquipe !== filters.teamName) return false;
      if (filters.brand && product.nomMarque !== filters.brand) return false;
      if (filters.season && product.nomSaison !== filters.season) return false;
      const price = Number(product.prixTTC);
      if (minPrice !== null && price < minPrice) return false;
      if (maxPrice !== null && price > maxPrice) return false;
      const stock = stockLevels[product.id] ?? (product.enStock ? 'IN_STOCK' : 'OUT_OF_STOCK');
      if (filters.inStockOnly && stock === 'OUT_OF_STOCK') return false;
      if (query) {
        const haystack = normalize([product.titre, product.nomEquipe, product.nomMarque, product.nomSaison].filter(Boolean).join(' '));
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
    if (sort === 'price_asc') return [...filtered].sort((a, b) => Number(a.prixTTC) - Number(b.prixTTC));
    if (sort === 'price_desc') return [...filtered].sort((a, b) => Number(b.prixTTC) - Number(a.prixTTC));
    return filtered;
  }, [filters, products, search, sort, stockLevels, teamTypes]);

  const openFilters = () => {
    setDraftFilters({ ...filters });
    setFiltersVisible(true);
  };
  const chooseCategory = (category: CatalogueFilterState['category']) => {
    setFilters((current) => ({
      ...current,
      category,
      teamName: category === 'ALL' || current.teamType === category ? current.teamName : null,
      teamType: category === 'CLUB' || category === 'SELECTION' ? category : null,
    }));
  };

  if (!isReady) return <View style={styles.centered}><ActivityIndicator color={couleurs.accent} size="large" /></View>;
  if (!accessToken) return <Redirect href="/" />;

  const activeFilters = countActiveFilters(filters);
  const sortLabel = SORT_OPTIONS.find((option) => option.value === sort)?.label ?? 'Pertinence';

  return (
    <View style={styles.screen}>
      <CatalogueHeader
        cartCount={cartCount}
        paddingTop={insets.top}
        onMenu={() => setMenuVisible(true)}
        onSearch={() => router.navigate('/recherche' as Href)}
        onCart={() => router.navigate('/panier' as Href)}
      />

      <FlatList
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.listContent}
        data={state === 'ready' ? displayedProducts : []}
        keyExtractor={(product) => String(product.id)}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.catalogueHeader}>
            <Text style={styles.title}>Maillots de football</Text>
            <Text style={styles.subtitle}>Clubs et sélections nationales</Text>

            <View style={styles.searchBox}>
              <Feather name="search" size={20} color={couleurs.attenue} />
              <TextInput
                accessibilityLabel="Rechercher un maillot"
                onChangeText={setSearch}
                placeholder="Rechercher un maillot (club, sélection, saison...)"
                placeholderTextColor={couleurs.attenue}
                returnKeyType="search"
                style={styles.searchInput}
                value={search}
              />
              {search ? <Pressable accessibilityLabel="Effacer la recherche" onPress={() => setSearch('')}><Feather name="x-circle" size={18} color={couleurs.attenue} /></Pressable> : null}
            </View>

            <View style={styles.categories}>
              {([
                ['ALL', 'Tous'],
                ['CLUB', 'Clubs'],
                ['SELECTION', 'Sélections'],
              ] as const).map(([category, label]) => (
                <Pressable
                  key={category}
                  accessibilityRole="button"
                  accessibilityState={{ selected: filters.category === category }}
                  onPress={() => chooseCategory(category)}
                  style={[styles.category, filters.category === category && styles.categoryActive]}
                >
                  <Text numberOfLines={1} style={[styles.categoryText, filters.category === category && styles.categoryTextActive]}>{label}</Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.controls}>
              <Pressable accessibilityRole="button" onPress={openFilters} style={[styles.controlButton, activeFilters > 0 && styles.controlButtonActive]}>
                <Feather name="filter" size={17} color={activeFilters > 0 ? couleurs.accent : couleurs.encre} />
                <Text style={styles.controlText}>Filtres</Text>
                {activeFilters > 0 ? <View style={styles.filterCount}><Text style={styles.filterCountText}>{activeFilters}</Text></View> : null}
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => setSortVisible(true)} style={[styles.controlButton, styles.sortButton]}>
                <Text numberOfLines={1} style={styles.controlText}>Trier : {sortLabel}</Text>
                <Feather name="chevron-down" size={17} color={couleurs.encre} />
              </Pressable>
            </View>

            <Text style={styles.count}>{displayedProducts.length} maillot{displayedProducts.length > 1 ? 's' : ''}</Text>
            {message ? <View style={styles.notice}><Text style={styles.noticeText}>{message}</Text></View> : null}
            {state === 'loading' ? <View style={styles.statePanel}><ActivityIndicator color={couleurs.accent} /><Text style={styles.stateText}>Chargement du catalogue…</Text></View> : null}
            {state === 'error' ? <View style={styles.statePanel}><Text style={styles.stateText}>{message}</Text><Pressable onPress={() => void loadProducts()} style={styles.retryButton}><Text style={styles.retryText}>Réessayer</Text></Pressable></View> : null}
          </View>
        }
        ListEmptyComponent={state === 'ready' ? <View style={styles.empty}><Feather name="search" size={28} color={couleurs.attenue} /><Text style={styles.emptyTitle}>Aucun maillot trouvé</Text><Text style={styles.stateText}>Modifie ta recherche ou réinitialise les filtres.</Text></View> : null}
        numColumns={2}
        onRefresh={() => void loadProducts()}
        refreshing={state === 'loading'}
        renderItem={({ item }) => (
          <View style={styles.gridItem}>
            <ProductCard
              favorite={favoriteProductIds.has(item.id)}
              imageFailed={failedImages[item.id]}
              onImageError={() => setFailedImages((current) => ({ ...current, [item.id]: true }))}
              onToggleFavorite={() => void toggleFavorite(item.id)}
              pending={pendingProductIds.has(item.id)}
              product={item}
              stockLevel={stockLevels[item.id] ?? (item.enStock ? 'IN_STOCK' : 'OUT_OF_STOCK')}
            />
          </View>
        )}
        showsVerticalScrollIndicator={false}
      />

      <TabBar />

      <CatalogueFilterModal
        onApply={() => { setFilters({ ...draftFilters }); setFiltersVisible(false); }}
        onChange={setDraftFilters}
        onClose={() => setFiltersVisible(false)}
        references={references}
        value={draftFilters}
        visible={filtersVisible}
      />
      <SortModal onClose={() => setSortVisible(false)} onSelect={(value) => { setSort(value); setSortVisible(false); }} selected={sort} visible={sortVisible} />
      <NavigationMenu onClose={() => setMenuVisible(false)} onLogout={() => void logout()} onNavigate={(href) => { setMenuVisible(false); router.navigate(href); }} visible={menuVisible} />
    </View>
  );
}

function CatalogueHeader({ cartCount, paddingTop, onMenu, onSearch, onCart }: { cartCount: number; paddingTop: number; onMenu: () => void; onSearch: () => void; onCart: () => void }) {
  return (
    <View style={[styles.topbar, { paddingTop: Math.max(paddingTop, 10) }]}>
      <Pressable accessibilityLabel="Ouvrir la navigation" onPress={onMenu} style={styles.topbarButton}><Feather name="menu" size={27} color="#FFFFFF" /></Pressable>
      <Image accessibilityLabel="Logo O'kit" resizeMode="contain" source={require('../../assets/okit-logo.png')} style={styles.logo} />
      <View style={styles.topbarActions}>
        <Pressable accessibilityLabel="Rechercher" onPress={onSearch} style={styles.topbarButton}><Feather name="search" size={25} color="#FFFFFF" /></Pressable>
        <Pressable accessibilityLabel="Ouvrir le panier" onPress={onCart} style={styles.topbarButton}>
          <Feather name="shopping-cart" size={25} color="#FFFFFF" />
          {cartCount > 0 ? <View style={styles.cartBadge}><Text style={styles.cartBadgeText}>{cartCount > 99 ? '99+' : cartCount}</Text></View> : null}
        </Pressable>
      </View>
    </View>
  );
}

function SortModal({ visible, selected, onSelect, onClose }: { visible: boolean; selected: CatalogueSort; onSelect: (sort: CatalogueSort) => void; onClose: () => void }) {
  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <Pressable onPress={onClose} style={styles.modalOverlay}>
        <View style={styles.sortPanel}>
          <Text style={styles.modalTitle}>Trier les maillots</Text>
          {SORT_OPTIONS.map((option) => (
            <Pressable
              key={option.value}
              accessibilityState={{ selected: selected === option.value }}
              onPress={() => onSelect(option.value)}
              style={styles.sortOption}
            >
              <Text style={[styles.sortOptionText, selected === option.value && styles.sortOptionTextActive]}>{option.label}</Text>
              {selected === option.value ? <Feather name="check" size={18} color={couleurs.accent} /> : null}
            </Pressable>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}

function NavigationMenu({ visible, onClose, onNavigate, onLogout }: { visible: boolean; onClose: () => void; onNavigate: (href: Href) => void; onLogout: () => void }) {
  const links: { label: string; icon: keyof typeof Feather.glyphMap; href: Href }[] = [
    { label: 'Catalogue', icon: 'home', href: '/catalogue' },
    { label: 'Mes favoris', icon: 'heart', href: '/wishlist' },
    { label: 'Mon panier', icon: 'shopping-cart', href: '/panier' },
    { label: 'Mes commandes', icon: 'package', href: '/commandes' },
    { label: 'Mon compte', icon: 'user', href: '/compte' },
  ];
  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.menuOverlay}>
        <Pressable accessibilityLabel="Fermer la navigation" onPress={onClose} style={StyleSheet.absoluteFill} />
        <View style={styles.menuPanel}>
          <View style={styles.menuHeader}><Text style={styles.menuTitle}>Navigation</Text><Pressable accessibilityLabel="Fermer" onPress={onClose}><Feather name="x" size={22} color={couleurs.encre} /></Pressable></View>
          {links.map((link) => <Pressable key={link.label} onPress={() => onNavigate(link.href)} style={styles.menuLink}><Feather name={link.icon} size={19} color={couleurs.encre} /><Text style={styles.menuLinkText}>{link.label}</Text></Pressable>)}
          <View style={styles.themeRow}><Text style={styles.menuLinkText}>Thème</Text><ThemeToggle /></View>
          <Pressable onPress={onLogout} style={styles.logoutButton}><Feather name="log-out" size={18} color={couleurs.accent} /><Text style={styles.logoutText}>Se déconnecter</Text></Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: couleurs.fond, flex: 1 },
  centered: { alignItems: 'center', backgroundColor: couleurs.fond, flex: 1, justifyContent: 'center' },
  topbar: { alignItems: 'center', backgroundColor: '#C8102E', flexDirection: 'row', justifyContent: 'space-between', minHeight: 102, paddingBottom: 10, paddingHorizontal: 12 },
  topbarButton: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  logo: { bottom: 3, height: 88, left: '50%', position: 'absolute', transform: [{ translateX: -61 }], width: 122 },
  topbarActions: { flexDirection: 'row' },
  cartBadge: { alignItems: 'center', backgroundColor: '#071B2E', borderRadius: 10, justifyContent: 'center', minHeight: 19, minWidth: 19, paddingHorizontal: 4, position: 'absolute', right: 0, top: 0 },
  cartBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  listContent: { paddingBottom: 20, paddingHorizontal: 12 },
  catalogueHeader: { gap: 13, paddingBottom: 14, paddingTop: 22 },
  title: { color: couleurs.encre, fontSize: 29, fontWeight: '900', letterSpacing: -0.7 },
  subtitle: { color: couleurs.texte, fontSize: 17, marginTop: -8 },
  searchBox: { alignItems: 'center', backgroundColor: couleurs.carte, borderColor: couleurs.bordure, borderRadius: 15, borderWidth: 1.5, flexDirection: 'row', gap: 10, minHeight: 54, paddingHorizontal: 14 },
  searchInput: { color: couleurs.encre, flex: 1, fontSize: 14, minHeight: 50 },
  categories: { flexDirection: 'row', gap: 7 },
  category: { alignItems: 'center', backgroundColor: couleurs.carte, borderColor: couleurs.bordure, borderRadius: 999, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 44, paddingHorizontal: 6 },
  categoryActive: { backgroundColor: couleurs.accent, borderColor: couleurs.accent },
  categoryText: { color: couleurs.encre, fontSize: 12, fontWeight: '700' },
  categoryTextActive: { color: couleurs.accentTexte, fontWeight: '900' },
  controls: { flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  controlButton: { alignItems: 'center', backgroundColor: couleurs.carte, borderColor: couleurs.bordure, borderRadius: 13, borderWidth: 1, flexDirection: 'row', gap: 7, minHeight: 48, paddingHorizontal: 13 },
  controlButtonActive: { borderColor: couleurs.accent },
  sortButton: { flex: 1, justifyContent: 'space-between' },
  controlText: { color: couleurs.encre, flexShrink: 1, fontSize: 13, fontWeight: '800' },
  filterCount: { alignItems: 'center', backgroundColor: couleurs.accent, borderRadius: 9, height: 18, justifyContent: 'center', minWidth: 18, paddingHorizontal: 4 },
  filterCountText: { color: couleurs.accentTexte, fontSize: 10, fontWeight: '900' },
  count: { color: couleurs.texte, fontSize: 15, fontWeight: '700', marginTop: 4 },
  notice: { backgroundColor: couleurs.dangerFond, borderRadius: 12, padding: 12 },
  noticeText: { color: couleurs.erreurTexte, fontSize: 12, lineHeight: 18 },
  statePanel: { alignItems: 'center', backgroundColor: couleurs.carte, borderRadius: 16, gap: 10, padding: 24 },
  stateText: { color: couleurs.attenue, fontSize: 14, textAlign: 'center' },
  retryButton: { backgroundColor: couleurs.accent, borderRadius: 11, paddingHorizontal: 18, paddingVertical: 10 },
  retryText: { color: couleurs.accentTexte, fontWeight: '800' },
  row: { gap: 10 },
  gridItem: { flex: 1, marginBottom: 11, maxWidth: '50%' },
  empty: { alignItems: 'center', gap: 8, paddingHorizontal: 30, paddingVertical: 42 },
  emptyTitle: { color: couleurs.encre, fontSize: 18, fontWeight: '900' },
  modalOverlay: { alignItems: 'center', backgroundColor: 'rgba(1, 14, 27, 0.58)', flex: 1, justifyContent: 'center', padding: 24 },
  sortPanel: { backgroundColor: couleurs.carte, borderRadius: 20, padding: 18, width: '100%' },
  modalTitle: { color: couleurs.encre, fontSize: 20, fontWeight: '900', marginBottom: 10 },
  sortOption: { alignItems: 'center', borderTopColor: couleurs.bordure, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', minHeight: 50 },
  sortOptionText: { color: couleurs.texte, fontSize: 14, fontWeight: '700' },
  sortOptionTextActive: { color: couleurs.accent, fontWeight: '900' },
  menuOverlay: { backgroundColor: 'rgba(1, 14, 27, 0.58)', flex: 1 },
  menuPanel: { backgroundColor: couleurs.carte, bottom: 0, left: 0, padding: 20, position: 'absolute', top: 0, width: '82%' },
  menuHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 22, marginTop: 34 },
  menuTitle: { color: couleurs.encre, fontSize: 24, fontWeight: '900' },
  menuLink: { alignItems: 'center', borderBottomColor: couleurs.bordure, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 12, minHeight: 54 },
  menuLinkText: { color: couleurs.encre, flex: 1, fontSize: 15, fontWeight: '800' },
  themeRow: { alignItems: 'center', flexDirection: 'row', minHeight: 58 },
  logoutButton: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 'auto', paddingVertical: 16 },
  logoutText: { color: couleurs.accent, fontSize: 14, fontWeight: '900' },
});
