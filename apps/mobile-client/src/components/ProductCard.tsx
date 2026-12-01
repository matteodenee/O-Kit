import { Feather, Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { ProductSummary } from '../api/catalogue';
import type { ProductStockLevel } from '../api/stock';
import { couleurs, formatPrix } from '../commande/ui';

type Props = {
  product: ProductSummary;
  favorite: boolean;
  pending: boolean;
  onToggleFavorite: () => void;
  stockLevel: ProductStockLevel;
  imageFailed?: boolean;
  onImageError?: () => void;
};

/** Carte compacte du catalogue. L'ajout ouvre la fiche car la taille est obligatoire. */
export function ProductCard({ product, favorite, pending, onToggleFavorite, stockLevel, imageFailed, onImageError }: Props) {
  const router = useRouter();
  const hasImage = Boolean(product.photoUrl?.trim()) && !imageFailed;
  const outOfStock = stockLevel === 'OUT_OF_STOCK';
  const openProduct = () => router.navigate(`/produit/${product.id}`);

  return (
    <View style={styles.card}>
      <Pressable accessibilityRole="link" accessibilityLabel={`Voir ${product.titre}`} onPress={openProduct} style={styles.media}>
        {hasImage ? (
          <Image source={{ uri: product.photoUrl! }} style={styles.image} resizeMode="contain" onError={onImageError} />
        ) : (
          <View style={styles.fallback}>
            <Feather name="image" size={27} color={couleurs.attenue} />
            <Text style={styles.fallbackText} numberOfLines={2}>{(product.nomEquipe ?? product.nomMarque ?? 'O’KIT').toUpperCase()}</Text>
          </View>
        )}

        {outOfStock ? (
          <View style={[styles.flag, styles.flagOut]}><Text style={styles.flagText}>Épuisé</Text></View>
        ) : stockLevel === 'LOW_STOCK' ? (
          <View style={[styles.flag, styles.flagLow]}><Text style={styles.flagText}>Derniers</Text></View>
        ) : null}
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={favorite ? `Retirer ${product.titre} des favoris` : `Ajouter ${product.titre} aux favoris`}
        disabled={pending}
        hitSlop={6}
        onPress={onToggleFavorite}
        style={styles.heart}
      >
        {pending ? <ActivityIndicator color={couleurs.accent} size="small" /> : <Ionicons name={favorite ? 'heart' : 'heart-outline'} size={22} color={favorite ? couleurs.accent : couleurs.encre} />}
      </Pressable>

      <Pressable accessibilityRole="link" onPress={openProduct} style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>{product.titre}</Text>
        {product.nomSaison ? <Text style={styles.season} numberOfLines={1}>{product.nomSaison}</Text> : null}
        {!product.nomSaison && product.nomMarque ? <Text style={styles.season} numberOfLines={1}>{product.nomMarque}</Text> : null}
        <View style={styles.priceRow}>
          <Text style={styles.price}>{formatPrix(product.prixTTC)}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={outOfStock ? `${product.titre} est épuisé` : `Choisir les options de ${product.titre}`}
            disabled={outOfStock}
            onPress={openProduct}
            style={[styles.cartButton, outOfStock && styles.cartButtonDisabled]}
          >
            <Feather name="shopping-cart" size={17} color={couleurs.accentTexte} />
          </Pressable>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: couleurs.carte, borderColor: couleurs.bordure, borderRadius: 17, borderWidth: 1, elevation: 2, flex: 1, minHeight: 286, overflow: 'hidden', shadowColor: '#071B2E', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.08, shadowRadius: 8 },
  media: { alignItems: 'center', backgroundColor: couleurs.carte, height: 175, justifyContent: 'center', padding: 14 },
  image: { height: '100%', width: '100%' },
  fallback: { alignItems: 'center', gap: 8, padding: 12 },
  fallbackText: { color: couleurs.attenue, fontSize: 11, fontWeight: '800', letterSpacing: 0.5, textAlign: 'center' },
  flag: { borderRadius: 999, left: 10, paddingHorizontal: 9, paddingVertical: 4, position: 'absolute', top: 10 },
  flagLow: { backgroundColor: couleurs.accent },
  flagOut: { backgroundColor: couleurs.danger },
  flagText: { color: couleurs.accentTexte, fontSize: 10, fontWeight: '900' },
  heart: { alignItems: 'center', backgroundColor: couleurs.carte, borderRadius: 18, height: 36, justifyContent: 'center', position: 'absolute', right: 8, top: 8, width: 36 },
  body: { flex: 1, gap: 3, justifyContent: 'flex-end', padding: 11, paddingTop: 4 },
  title: { color: couleurs.encre, fontSize: 14, fontWeight: '900', lineHeight: 18 },
  season: { color: couleurs.attenue, fontSize: 13, lineHeight: 17 },
  priceRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 3 },
  price: { color: couleurs.encre, flexShrink: 1, fontSize: 16, fontWeight: '900' },
  cartButton: { alignItems: 'center', backgroundColor: couleurs.accent, borderRadius: 10, height: 36, justifyContent: 'center', width: 38 },
  cartButtonDisabled: { backgroundColor: couleurs.bordureForte, opacity: 0.6 },
});
