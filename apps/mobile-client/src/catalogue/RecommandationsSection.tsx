import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getProductById, ProductDetail } from '../api/catalogue';
import { getRecommendations } from '../api/recommendations';
import { useAuth } from '../auth/AuthProvider';
import { couleurs, formatPrix, ui } from '../commande/ui';

const LIMITE = 6;

type Props = {
  productId: number;
};

/**
 * Section « Vous aimerez aussi ».
 *
 * Elle reste totalement silencieuse : service arrêté, liste vide, réponse
 * invalide ou produit 404 la font disparaître sans message d'erreur.
 */
export function RecommandationsSection({ productId }: Props) {
  const { authenticatedFetch } = useAuth();
  const [produits, setProduits] = useState<ProductDetail[]>([]);
  const [loadedForProductId, setLoadedForProductId] = useState<number | null>(null);
  const [imagesEchouees, setImagesEchouees] = useState<Record<number, boolean>>({});

  useEffect(() => {
    let active = true;

    async function charger() {
      try {
        const reponse = await getRecommendations(authenticatedFetch, productId, LIMITE);
        const ids = Array.from(
            new Set(
                reponse.recommendations
                    .map((item) => Number(item.productId))
                    .filter((id) => Number.isInteger(id) && id > 0 && id !== productId)
            )
        ).slice(0, LIMITE);

        const resultats = await Promise.allSettled(
            ids.map((id) => getProductById(authenticatedFetch, id))
        );

        if (!active) return;

        // 404 (null) et erreurs unitaires sont ignorés ; seuls les produits
        // réellement chargés sont affichés, dédupliqués par identifiant.
        const charges = new Map<number, ProductDetail>();
        for (const resultat of resultats) {
          if (resultat.status !== 'fulfilled') continue;
          const produit = resultat.value;
          if (!produit || produit.id === productId) continue;
          charges.set(produit.id, produit);
        }
        setProduits(Array.from(charges.values()));
        setLoadedForProductId(productId);
      } catch {
        // Service arrêté ou réponse en erreur : la section disparaît.
        if (active) {
          setProduits([]);
          setLoadedForProductId(productId);
        }
      }
    }

    void charger();

    return () => {
      active = false;
    };
  }, [authenticatedFetch, productId]);

  if (loadedForProductId !== productId || produits.length === 0) {
    return null;
  }

  return (
    <View style={[ui.card, styles.section]}>
      <Text style={ui.sectionTitle}>Vous aimerez aussi</Text>
      <ScrollView
        contentContainerStyle={styles.liste}
        horizontal
        showsHorizontalScrollIndicator={false}
      >
        {produits.map((produit) => {
          const prix = Number(produit.prixApresPromotionTTC ?? produit.prixTTC);
          const image = Boolean(produit.photoUrl?.trim()) && !imagesEchouees[produit.id];
          return (
            <Link asChild href={`/produit/${produit.id}`} key={produit.id}>
              <Pressable accessibilityRole="link" style={styles.carte}>
                <View style={styles.media}>
                  {image ? (
                    <Image
                      onError={() =>
                        setImagesEchouees((current) => ({ ...current, [produit.id]: true }))
                      }
                      resizeMode="contain"
                      source={{ uri: produit.photoUrl! }}
                      style={styles.image}
                    />
                  ) : (
                    <Text numberOfLines={2} style={styles.mediaTexte}>
                      {(
                        produit.equipe?.nom ??
                        produit.marque?.nomMarque ??
                        'O’KIT'
                      ).toUpperCase()}
                    </Text>
                  )}
                </View>
                <Text numberOfLines={1} style={styles.marque}>
                  {produit.marque?.nomMarque ?? 'O’kit'}
                </Text>
                <Text numberOfLines={2} style={styles.titre}>
                  {produit.titre}
                </Text>
                <Text style={styles.prix}>{formatPrix(prix)}</Text>
              </Pressable>
            </Link>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 4 },
  liste: { gap: 12, paddingVertical: 4 },
  carte: {
    backgroundColor: couleurs.inputFond,
    borderColor: couleurs.bordure,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
    padding: 10,
    width: 168,
  },
  media: {
    alignItems: 'center',
    backgroundColor: couleurs.carte,
    borderRadius: 10,
    height: 116,
    justifyContent: 'center',
    marginBottom: 6,
    overflow: 'hidden',
    padding: 8,
  },
  image: { height: '100%', width: '100%' },
  mediaTexte: {
    color: couleurs.encre,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1,
    textAlign: 'center',
  },
  marque: {
    color: couleurs.eyebrow,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  titre: { color: couleurs.encre, fontSize: 14, fontWeight: '800', lineHeight: 19 },
  prix: { color: couleurs.encre, fontSize: 15, fontWeight: '800', marginTop: 2 },
});
