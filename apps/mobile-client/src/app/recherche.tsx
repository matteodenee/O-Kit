import { useCallback, useEffect, useMemo, useState } from 'react';
import { Feather } from '@expo/vector-icons';
import { Redirect } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { getActiveProducts, ProductSummary } from '../api/catalogue';
import { aggregateProductStockLevel, getStockStatusMap, ProductStockLevel } from '../api/stock';
import { addWishlistProduct, listWishlist, removeWishlistProduct, WishlistApiError } from '../api/wishlist';
import { useAuth } from '../auth/AuthProvider';
import { couleurs } from '../commande/ui';
import { ProductCard } from '../components/ProductCard';
import { TabBar } from '../components/TabBar';
import { useBadges } from '../state/BadgesProvider';

function normalise(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

export default function RechercheScreen() {
  const { accessToken, authenticatedFetch, isReady } = useAuth();
  const { setWishlistCount } = useBadges();
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [stockLevels, setStockLevels] = useState<Record<number, ProductStockLevel>>({});
  const [favorites, setFavorites] = useState<Set<number>>(new Set());
  const [pending, setPending] = useState<Set<number>>(new Set());
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isReady || !accessToken) return;
    let active = true;
    (async () => {
      try {
        const page = await getActiveProducts(authenticatedFetch);
        let favoriteIds = new Set<number>();
        try {
          const wishlist = await listWishlist(authenticatedFetch);
          favoriteIds = new Set(wishlist.map((item) => item.productId));
        } catch (error) {
          if (!(error instanceof WishlistApiError && error.status === 409)) throw error;
        }
        const variantIds = page.content.flatMap((p) => p.varianteIds ?? []);
        let levels: Record<number, ProductStockLevel> = {};
        if (variantIds.length > 0) {
          try {
            const statuses = await getStockStatusMap(authenticatedFetch, variantIds);
            for (const product of page.content) {
              const ids = product.varianteIds ?? [];
              levels[product.id] = ids.length === 0 ? (product.enStock ? 'IN_STOCK' : 'OUT_OF_STOCK') : aggregateProductStockLevel(ids, statuses);
            }
          } catch {
            levels = {};
          }
        }
        if (!active) return;
        setProducts(page.content);
        setFavorites(favoriteIds);
        setStockLevels(levels);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [accessToken, authenticatedFetch, isReady]);

  const toggleFavorite = useCallback(
    async (productId: number) => {
      if (pending.has(productId)) return;
      const wasFavorite = favorites.has(productId);
      setPending((current) => new Set(current).add(productId));
      try {
        if (wasFavorite) await removeWishlistProduct(authenticatedFetch, productId);
        else await addWishlistProduct(authenticatedFetch, productId);
        setFavorites((current) => {
          const updated = new Set(current);
          if (wasFavorite) updated.delete(productId);
          else updated.add(productId);
          return updated;
        });
        setWishlistCount((c) => (wasFavorite ? Math.max(0, c - 1) : c + 1));
      } catch {
        // silencieux : l'écran Recherche n'affiche pas d'erreur bloquante pour un favori.
      } finally {
        setPending((current) => {
          const updated = new Set(current);
          updated.delete(productId);
          return updated;
        });
      }
    },
    [authenticatedFetch, favorites, pending, setWishlistCount],
  );

  const populaires = useMemo(() => {
    const teams = products.map((p) => p.nomEquipe).filter((v): v is string => Boolean(v));
    const brands = products.map((p) => p.nomMarque).filter((v): v is string => Boolean(v));
    return Array.from(new Set([...teams, ...brands])).slice(0, 8);
  }, [products]);

  const results = useMemo(() => {
    const q = normalise(query.trim());
    if (!q) return [];
    return products.filter((p) =>
      [p.titre, p.nomMarque, p.nomEquipe, p.nomSaison].some((field) => field && normalise(field).includes(q)),
    );
  }, [products, query]);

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
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.searchRow}>
          <View style={styles.search}>
            <Feather name="search" size={18} color={couleurs.attenue} />
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder="Chercher maillot, club, sélection…"
              placeholderTextColor={couleurs.attenue}
              style={styles.input}
              returnKeyType="search"
            />
          </View>
          {query.length > 0 ? (
            <Pressable accessibilityRole="button" onPress={() => setQuery('')}>
              <Text style={styles.cancel}>Annuler</Text>
            </Pressable>
          ) : null}
        </View>

        {loading ? (
          <View style={styles.statePanel}>
            <ActivityIndicator color={couleurs.accent} />
          </View>
        ) : query.trim().length === 0 ? (
          <>
            <Text style={styles.eyebrow}>RECHERCHES POPULAIRES</Text>
            <View style={styles.chipsWrap}>
              {populaires.map((term) => (
                <Pressable key={term} accessibilityRole="button" onPress={() => setQuery(term)} style={styles.chip}>
                  <Text style={styles.chipText}>{term}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : results.length === 0 ? (
          <View style={styles.statePanel}>
            <Text style={styles.stateTitle}>Aucun résultat</Text>
            <Text style={styles.stateText}>Rien ne correspond à « {query.trim()} ».</Text>
          </View>
        ) : (
          <>
            <Text style={styles.eyebrow}>
              {results.length} RÉSULTAT{results.length > 1 ? 'S' : ''}
            </Text>
            <View style={styles.grid}>
              {results.map((product) => (
                <View key={product.id} style={styles.gridItem}>
                  <ProductCard
                    product={product}
                    favorite={favorites.has(product.id)}
                    pending={pending.has(product.id)}
                    onToggleFavorite={() => void toggleFavorite(product.id)}
                    stockLevel={stockLevels[product.id] ?? (product.enStock ? 'IN_STOCK' : 'OUT_OF_STOCK')}
                    imageFailed={failedImages[product.id]}
                    onImageError={() => setFailedImages((current) => ({ ...current, [product.id]: true }))}
                  />
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>

      <TabBar />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: couleurs.fond },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: couleurs.fond },
  content: { padding: 16, gap: 14, paddingBottom: 24 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  search: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: couleurs.inputFond,
    borderRadius: 14, borderWidth: 1, borderColor: couleurs.bordure, paddingHorizontal: 14, minHeight: 50,
  },
  input: { flex: 1, color: couleurs.encre, fontSize: 14, paddingVertical: 0 },
  cancel: { color: couleurs.accent, fontSize: 14, fontWeight: '800' },
  eyebrow: { color: couleurs.attenue, fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: { backgroundColor: couleurs.inputFond, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: couleurs.bordure },
  chipText: { color: couleurs.encre, fontSize: 13, fontWeight: '700' },
  statePanel: { backgroundColor: couleurs.carte, borderRadius: 16, borderWidth: 1, borderColor: couleurs.bordure, padding: 24, alignItems: 'center', gap: 10, marginTop: 8 },
  stateTitle: { color: couleurs.encre, fontSize: 18, fontWeight: '800' },
  stateText: { color: couleurs.attenue, fontSize: 14, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  gridItem: { width: '48%' },
});
