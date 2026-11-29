import { useCallback, useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { type Href, Redirect, useRouter } from 'expo-router';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getProductById, getProductPhotos, ProductDetail } from '../api/catalogue';
import { aggregateProductStockLevel, getStockStatusMap, ProductStockLevel } from '../api/stock';
import { listWishlist, removeWishlistProduct, WishlistItem } from '../api/wishlist';
import { useAuth } from '../auth/AuthProvider';
import { couleurs, formatPrix } from '../commande/ui';
import { TabBar } from '../components/TabBar';
import { useBadges } from '../state/BadgesProvider';

type WishlistProduct = { item: WishlistItem; product: ProductDetail | null };
type WishlistState = 'loading' | 'ready' | 'error';

export default function WishlistScreen() {
  const router = useRouter();
  const { accessToken, authenticatedFetch, isReady } = useAuth();
  const { setWishlistCount } = useBadges();
  const [products, setProducts] = useState<WishlistProduct[]>([]);
  const [photos, setPhotos] = useState<Record<number, string>>({});
  const [stockLevels, setStockLevels] = useState<Record<number, ProductStockLevel>>({});
  const [state, setState] = useState<WishlistState>('loading');
  const [message, setMessage] = useState<string | null>(null);
  const [pendingProductIds, setPendingProductIds] = useState<Set<number>>(new Set());

  const loadStockLevels = useCallback(
    async (enriched: WishlistProduct[]) => {
      const varianteIds = enriched.flatMap(({ product }) => product?.variantes.map((v) => v.id) ?? []);
      if (varianteIds.length === 0) return {};
      try {
        const statuses = await getStockStatusMap(authenticatedFetch, varianteIds);
        const levels: Record<number, ProductStockLevel> = {};
        for (const { product } of enriched) {
          if (!product) continue;
          levels[product.id] = aggregateProductStockLevel(product.variantes.map((v) => v.id), statuses);
        }
        return levels;
      } catch {
        return {};
      }
    },
    [authenticatedFetch],
  );

  const fetchWishlist = useCallback(async () => {
    const items = await listWishlist(authenticatedFetch);
    const enrichedProducts = await Promise.all(
      items.map(async (item) => ({ item, product: await getProductById(authenticatedFetch, item.productId) })),
    );
    const levels = await loadStockLevels(enrichedProducts);
    return { enrichedProducts, levels };
  }, [authenticatedFetch, loadStockLevels]);

  const loadWishlist = useCallback(async () => {
    setState('loading');
    setMessage(null);
    try {
      const { enrichedProducts, levels } = await fetchWishlist();
      setProducts(enrichedProducts);
      setStockLevels(levels);
      setState('ready');
    } catch (error: unknown) {
      setState('error');
      setMessage(error instanceof Error ? error.message : 'Tes favoris sont temporairement indisponibles.');
    }
  }, [fetchWishlist]);

  useEffect(() => {
    if (!isReady || !accessToken) return;
    let active = true;
    void getProductPhotos(authenticatedFetch).then((p) => {
      if (active) setPhotos(p);
    });
    fetchWishlist()
      .then(({ enrichedProducts, levels }) => {
        if (!active) return;
        setProducts(enrichedProducts);
        setStockLevels(levels);
        setState('ready');
      })
      .catch((error: unknown) => {
        if (!active) return;
        setState('error');
        setMessage(error instanceof Error ? error.message : 'Tes favoris sont temporairement indisponibles.');
      });
    return () => {
      active = false;
    };
  }, [accessToken, authenticatedFetch, fetchWishlist, isReady]);

  const removeFavorite = useCallback(
    async (productId: number) => {
      if (pendingProductIds.has(productId)) return;
      setPendingProductIds((current) => new Set(current).add(productId));
      setMessage(null);
      try {
        await removeWishlistProduct(authenticatedFetch, productId);
        setProducts((current) => current.filter(({ item }) => item.productId !== productId));
        setWishlistCount((c) => Math.max(0, c - 1));
      } catch (error: unknown) {
        setMessage(error instanceof Error ? error.message : 'Le favori n’a pas pu être retiré.');
      } finally {
        setPendingProductIds((current) => {
          const updated = new Set(current);
          updated.delete(productId);
          return updated;
        });
      }
    },
    [authenticatedFetch, pendingProductIds, setWishlistCount],
  );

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
        <Text style={styles.title}>WISHLIST ({products.length})</Text>

        {message ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{message}</Text>
          </View>
        ) : null}

        {state === 'loading' ? (
          <View style={styles.statePanel}>
            <ActivityIndicator color={couleurs.accent} />
          </View>
        ) : null}

        {state === 'error' ? (
          <View style={styles.statePanel}>
            <Text style={styles.stateText}>{message}</Text>
            <Pressable accessibilityRole="button" onPress={() => void loadWishlist()} style={styles.retryBtn}>
              <Text style={styles.retryText}>Réessayer</Text>
            </Pressable>
          </View>
        ) : null}

        {state === 'ready' && products.length === 0 ? (
          <View style={styles.statePanel}>
            <Ionicons name="heart-outline" size={40} color={couleurs.attenue} />
            <Text style={styles.stateTitle}>Ta wishlist est vide</Text>
            <Text style={styles.stateText}>Touche le cœur d’un maillot pour l’ajouter ici.</Text>
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/catalogue')} style={styles.retryBtn}>
              <Text style={styles.retryText}>Découvrir le catalogue</Text>
            </Pressable>
          </View>
        ) : null}

        {state === 'ready' && products.length > 0
          ? products.map(({ item, product }) => {
              const unavailable = !product || product.statut === 'DESACTIVE';
              const stockLevel = product ? stockLevels[product.id] ?? (product.enStock ? 'IN_STOCK' : 'OUT_OF_STOCK') : 'OUT_OF_STOCK';
              const promo = product?.prixApresPromotionTTC != null && product.prixApresPromotionTTC < product.prixTTC;
              const initiales = (product?.equipe?.nom ?? product?.marque?.nomMarque ?? 'OK').slice(0, 3).toUpperCase();
              return (
                <View key={item.productId} style={styles.card}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={!product}
                    onPress={() => router.navigate(`/produit/${item.productId}` as Href)}
                    style={styles.cardTap}
                  >
                    {photos[item.productId] ? (
                      <Image source={{ uri: photos[item.productId] }} style={styles.thumb} resizeMode="cover" />
                    ) : (
                      <View style={styles.thumb}>
                        <Text style={styles.thumbText}>{initiales}</Text>
                      </View>
                    )}
                    <View style={styles.cardBody}>
                      <Text style={styles.cardBrand} numberOfLines={1}>
                        {(product?.marque?.nomMarque ?? 'O’KIT').toUpperCase()}
                      </Text>
                      <Text style={styles.cardTitle} numberOfLines={2}>
                        {(product?.titre ?? `Produit #${item.productId}`).toUpperCase()}
                      </Text>
                      {product ? (
                        <View style={styles.priceRow}>
                          <Text style={styles.price}>{formatPrix(product.prixApresPromotionTTC ?? product.prixTTC)}</Text>
                          {promo ? <Text style={styles.oldPrice}>{formatPrix(product.prixTTC)}</Text> : null}
                          {unavailable || stockLevel === 'OUT_OF_STOCK' ? <Text style={styles.outTag}>Épuisé</Text> : null}
                        </View>
                      ) : (
                        <Text style={styles.cardMeta}>Produit introuvable — retire-le de tes favoris.</Text>
                      )}
                    </View>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Retirer des favoris"
                    disabled={pendingProductIds.has(item.productId)}
                    onPress={() => void removeFavorite(item.productId)}
                    style={styles.heart}
                  >
                    {pendingProductIds.has(item.productId) ? (
                      <ActivityIndicator color="#ff5a5a" size="small" />
                    ) : (
                      <Ionicons name="heart" size={22} color="#ff5a5a" />
                    )}
                  </Pressable>
                </View>
              );
            })
          : null}
      </ScrollView>

      <TabBar />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: couleurs.fond },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: couleurs.fond },
  content: { padding: 16, gap: 12, paddingBottom: 24 },
  title: { color: couleurs.encre, fontSize: 22, fontWeight: '900', letterSpacing: 0.5, marginBottom: 2 },
  notice: { backgroundColor: couleurs.dangerFond, borderRadius: 12, padding: 14 },
  noticeText: { color: couleurs.erreurTexte, fontSize: 13 },
  statePanel: { backgroundColor: couleurs.carte, borderRadius: 16, borderWidth: 1, borderColor: couleurs.bordure, padding: 28, alignItems: 'center', gap: 10, marginTop: 8 },
  stateTitle: { color: couleurs.encre, fontSize: 18, fontWeight: '800' },
  stateText: { color: couleurs.attenue, fontSize: 14, textAlign: 'center' },
  retryBtn: { backgroundColor: couleurs.accent, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12, marginTop: 4 },
  retryText: { color: couleurs.accentTexte, fontSize: 14, fontWeight: '800' },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: couleurs.carte, borderRadius: 16, borderWidth: 1, borderColor: couleurs.bordure, padding: 12 },
  cardTap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14 },
  thumb: { width: 60, height: 60, borderRadius: 12, backgroundColor: couleurs.inputFond, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  thumbText: { color: couleurs.attenue, fontSize: 13, fontWeight: '900', letterSpacing: 0.5 },
  cardBody: { flex: 1, gap: 3 },
  cardBrand: { color: couleurs.attenue, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  cardTitle: { color: couleurs.encre, fontSize: 14, fontWeight: '800', lineHeight: 18 },
  cardMeta: { color: couleurs.attenue, fontSize: 12 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  price: { color: couleurs.vert, fontSize: 15, fontWeight: '900' },
  oldPrice: { color: couleurs.attenue, fontSize: 13, textDecorationLine: 'line-through' },
  outTag: { color: couleurs.danger, fontSize: 11, fontWeight: '800' },
  heart: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
