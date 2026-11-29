import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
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

/** Carte produit de la grille (Accueil / Recherche). Vraies données uniquement. */
export function ProductCard({ product, favorite, pending, onToggleFavorite, stockLevel, imageFailed, onImageError }: Props) {
  const hasImage = Boolean(product.photoUrl?.trim()) && !imageFailed;
  const eyebrow = [product.nomMarque, product.nomEquipe].filter(Boolean).join(' · ').toUpperCase();

  return (
    <View style={styles.card}>
      <Link asChild href={`/produit/${product.id}`}>
        <Pressable accessibilityRole="link" style={styles.media}>
          {hasImage ? (
            <Image source={{ uri: product.photoUrl! }} style={styles.image} resizeMode="cover" onError={onImageError} />
          ) : (
            <View style={styles.fallback}>
              <Text style={styles.fallbackText} numberOfLines={2}>
                {(product.nomEquipe ?? product.nomMarque ?? 'O’KIT').toUpperCase()}
              </Text>
            </View>
          )}
          {stockLevel === 'OUT_OF_STOCK' ? (
            <View style={[styles.flag, styles.flagOut]}>
              <Text style={styles.flagText}>Épuisé</Text>
            </View>
          ) : stockLevel === 'LOW_STOCK' ? (
            <View style={[styles.flag, styles.flagLow]}>
              <Text style={styles.flagText}>Derniers</Text>
            </View>
          ) : null}
        </Pressable>
      </Link>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={favorite ? `Retirer ${product.titre} des favoris` : `Ajouter ${product.titre} aux favoris`}
        disabled={pending}
        onPress={onToggleFavorite}
        style={styles.heart}
      >
        {pending ? (
          <ActivityIndicator color={couleurs.accent} size="small" />
        ) : (
          <Ionicons name={favorite ? 'heart' : 'heart-outline'} size={18} color={favorite ? '#ff5a5a' : '#fff'} />
        )}
      </Pressable>

      <Link asChild href={`/produit/${product.id}`}>
        <Pressable accessibilityRole="link" style={styles.body}>
          {eyebrow ? <Text style={styles.eyebrow} numberOfLines={1}>{eyebrow}</Text> : null}
          <Text style={styles.title} numberOfLines={2}>{product.titre.toUpperCase()}</Text>
          <Text style={styles.price}>{formatPrix(product.prixTTC)}</Text>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, backgroundColor: couleurs.carte, borderRadius: 16, borderWidth: 1, borderColor: couleurs.bordure, overflow: 'hidden' },
  media: { aspectRatio: 1, backgroundColor: couleurs.inputFond, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  fallback: { alignItems: 'center', padding: 12 },
  fallbackText: { color: couleurs.attenue, fontSize: 12, fontWeight: '800', letterSpacing: 1, textAlign: 'center' },
  flag: { position: 'absolute', top: 10, left: 10, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  flagLow: { backgroundColor: couleurs.accent },
  flagOut: { backgroundColor: couleurs.danger },
  flagText: { color: couleurs.accentTexte, fontSize: 11, fontWeight: '900' },
  heart: {
    position: 'absolute', top: 10, right: 10, width: 34, height: 34, borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center',
  },
  body: { padding: 12, gap: 5 },
  eyebrow: { color: couleurs.attenue, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: couleurs.encre, fontSize: 13.5, fontWeight: '800', letterSpacing: 0.2, lineHeight: 18 },
  price: { color: couleurs.vert, fontSize: 16, fontWeight: '900', marginTop: 2 },
});
