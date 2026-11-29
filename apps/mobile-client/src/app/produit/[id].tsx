import { Feather, Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { getProduct, ORDRE_TAILLES, ProductDetail } from '../../api/catalogue';
import { ajouterAuPanier, FLOCAGE_PRIX_HT, FLOCAGE_TEXTE_MAX, QUANTITE_MAX } from '../../api/commande';
import { getStockStatuses, StockStatus } from '../../api/stock';
import { addWishlistProduct, listWishlist, removeWishlistProduct } from '../../api/wishlist';
import { useAuth } from '../../auth/AuthProvider';
import { couleurs, formatPrix, prixTtc, ui } from '../../commande/ui';
import { RecommandationsSection } from '../../catalogue/RecommandationsSection';
import { TabBar } from '../../components/TabBar';
import { useBadges } from '../../state/BadgesProvider';

const TEXTE_FLOCAGE_VALIDE = /^[\p{L} .'-]+$/u;

export default function ProduitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const idProduit = Number(id);
  const router = useRouter();
  const { accessToken, authenticatedFetch, isReady } = useAuth();
  const { refreshCart, setCartCount, setWishlistCount } = useBadges();

  const [produit, setProduit] = useState<ProductDetail | null>(null);
  const [stocks, setStocks] = useState<Record<number, StockStatus>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  const [idVariante, setIdVariante] = useState<number | null>(null);
  const [quantite, setQuantite] = useState(1);
  const [avecFlocage, setAvecFlocage] = useState(false);
  const [texteFlocage, setTexteFlocage] = useState('');
  const [numeroFlocage, setNumeroFlocage] = useState('');

  const [favorite, setFavorite] = useState(false);
  const [favPending, setFavPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!isReady || !accessToken || !Number.isFinite(idProduit)) return;
    let active = true;
    getProduct(authenticatedFetch, idProduit)
      .then(async (loaded) => {
        if (!active) return;
        setProduit(loaded);
        try {
          const statuts = await getStockStatuses(authenticatedFetch, loaded.variantes.map((v) => v.id));
          if (active) setStocks(Object.fromEntries(statuts.map((s) => [s.variantId, s.status])));
        } catch {
          // statut de stock optionnel
        }
        try {
          const wishlist = await listWishlist(authenticatedFetch);
          if (active) setFavorite(wishlist.some((w) => w.productId === idProduit));
        } catch {
          // favori optionnel
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Ce maillot est indisponible.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, authenticatedFetch, idProduit, isReady]);

  const variantes = useMemo(
    () => [...(produit?.variantes ?? [])].sort((a, b) => ORDRE_TAILLES.indexOf(a.taille) - ORDRE_TAILLES.indexOf(b.taille)),
    [produit],
  );

  if (!isReady) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={couleurs.accent} size="large" />
      </View>
    );
  }
  if (!accessToken) return <Redirect href="/" />;

  const prixUnitaire = produit ? Number(produit.prixApresPromotionTTC ?? produit.prixTTC) : 0;
  const promo = produit?.prixApresPromotionTTC != null && produit.prixApresPromotionTTC < produit.prixTTC;
  const remise = promo && produit ? Math.round((1 - produit.prixApresPromotionTTC! / produit.prixTTC) * 100) : 0;
  const prixFlocage = produit ? prixTtc(FLOCAGE_PRIX_HT, Number(produit.tauxTva)) : 0;
  const flocable = produit?.estFlocable === true;
  const total = (prixUnitaire + (avecFlocage ? prixFlocage : 0)) * quantite;
  const hasImage = Boolean(produit?.photoUrl?.trim()) && !imageFailed;

  async function toggleFavorite() {
    if (!produit || favPending) return;
    setFavPending(true);
    const wasFavorite = favorite;
    try {
      if (wasFavorite) await removeWishlistProduct(authenticatedFetch, produit.id);
      else await addWishlistProduct(authenticatedFetch, produit.id);
      setFavorite(!wasFavorite);
      setWishlistCount((c) => (wasFavorite ? Math.max(0, c - 1) : c + 1));
    } catch {
      // silencieux
    } finally {
      setFavPending(false);
    }
  }

  async function ajouter() {
    setActionError(null);
    if (!produit || idVariante === null) {
      setActionError('Choisis une taille.');
      return;
    }
    let flocage: { texte: string; numero: number } | undefined;
    if (avecFlocage) {
      const texte = texteFlocage.trim();
      const numero = Number(numeroFlocage);
      if (!texte || !TEXTE_FLOCAGE_VALIDE.test(texte)) {
        setActionError('Le nom floqué ne peut contenir que des lettres, espaces, points, apostrophes et tirets.');
        return;
      }
      if (numeroFlocage === '' || !Number.isInteger(numero) || numero < 0 || numero > 99) {
        setActionError('Le numéro doit être compris entre 0 et 99.');
        return;
      }
      flocage = { texte, numero };
    }
    setBusy(true);
    try {
      await ajouterAuPanier(authenticatedFetch, { idProduit: produit.id, idVariante, quantite, flocage });
      setCartCount((c) => c + quantite);
      setQuantite(1);
      void refreshCart();
    } catch (addError) {
      setActionError(addError instanceof Error ? addError.message : "L'article n'a pas pu être ajouté.");
    } finally {
      setBusy(false);
    }
  }

  const specs = produit
    ? [
        { label: 'MARQUE', value: produit.marque?.nomMarque },
        { label: 'ÉQUIPE', value: produit.equipe?.nom },
        { label: 'SAISON', value: produit.saison?.nom },
        { label: 'FLOCAGE', value: flocable ? 'Disponible' : 'Indisponible' },
      ].filter((s) => Boolean(s.value))
    : [];

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          {hasImage ? (
            <Image source={{ uri: produit!.photoUrl! }} style={styles.heroImage} resizeMode="cover" onError={() => setImageFailed(true)} />
          ) : (
            <View style={styles.heroFallback}>
              <Text style={styles.heroFallbackText} numberOfLines={2}>
                {(produit?.equipe?.nom ?? produit?.marque?.nomMarque ?? 'O’KIT').toUpperCase()}
              </Text>
            </View>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel="Retour" onPress={() => router.back()} style={[styles.heroBtn, styles.heroBack]}>
            <Feather name="chevron-left" size={22} color="#fff" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} disabled={favPending} onPress={() => void toggleFavorite()} style={[styles.heroBtn, styles.heroHeart]}>
            {favPending ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name={favorite ? 'heart' : 'heart-outline'} size={20} color={favorite ? '#ff5a5a' : '#fff'} />}
          </Pressable>
          {promo ? (
            <View style={styles.promoBadge}>
              <Text style={styles.promoText}>-{remise}%</Text>
            </View>
          ) : null}
        </View>

        {loading ? (
          <View style={ui.loadingBlock}>
            <ActivityIndicator color={couleurs.accent} />
            <Text style={ui.muted}>Chargement du maillot…</Text>
          </View>
        ) : null}
        {error ? (
          <View style={[ui.notice, ui.noticeError]}>
            <Text style={ui.noticeErrorText}>{error}</Text>
          </View>
        ) : null}

        {produit ? (
          <View style={styles.body}>
            <Text style={styles.eyebrow} numberOfLines={1}>
              {[produit.marque?.nomMarque, produit.equipe?.nom, produit.saison?.nom].filter(Boolean).join(' · ').toUpperCase()}
            </Text>
            <Text style={styles.title}>{produit.titre.toUpperCase()}</Text>

            <View style={styles.priceRow}>
              <Text style={styles.price}>{formatPrix(prixUnitaire)}</Text>
              {promo ? <Text style={styles.oldPrice}>{formatPrix(produit.prixTTC)}</Text> : null}
              {promo ? (
                <View style={styles.promoPill}>
                  <Text style={styles.promoText}>-{remise}%</Text>
                </View>
              ) : null}
            </View>

            {produit.couleursPrincipales ? <Text style={styles.colors}>COULEURS · {produit.couleursPrincipales}</Text> : null}
            {produit.description ? <Text style={styles.description}>{produit.description}</Text> : null}

            {/* Taille */}
            <View style={styles.sizeHeader}>
              <Text style={styles.blockTitle}>Taille</Text>
              {idVariante === null ? <Text style={styles.sizeHint}>Choisis une taille</Text> : null}
            </View>
            <View style={styles.sizes}>
              {variantes.map((variante) => {
                const statut = stocks[variante.id];
                const epuise = statut === 'OUT_OF_STOCK';
                const choisie = variante.id === idVariante;
                return (
                  <Pressable
                    key={variante.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: choisie, disabled: epuise }}
                    disabled={epuise}
                    onPress={() => setIdVariante(variante.id)}
                    style={[styles.size, choisie && styles.sizeSelected, epuise && styles.sizeOut]}
                  >
                    <Text style={[styles.sizeText, choisie && styles.sizeTextSelected, epuise && styles.sizeTextOut]}>{variante.taille}</Text>
                    {statut === 'LOW_STOCK' && !choisie ? <View style={styles.sizeDot} /> : null}
                  </Pressable>
                );
              })}
            </View>
            {variantes.length === 0 ? <Text style={ui.muted}>Aucune taille disponible.</Text> : null}

            {/* Quantité */}
            <View style={styles.qtyRow}>
              <Text style={styles.blockTitle}>Quantité</Text>
              <View style={ui.stepper}>
                <Pressable accessibilityLabel="Diminuer" disabled={quantite <= 1} onPress={() => setQuantite((q) => q - 1)} style={[ui.stepperButton, quantite <= 1 && ui.disabled]}>
                  <Text style={ui.stepperButtonText}>−</Text>
                </Pressable>
                <Text style={ui.stepperValue}>{quantite}</Text>
                <Pressable accessibilityLabel="Augmenter" disabled={quantite >= QUANTITE_MAX} onPress={() => setQuantite((q) => q + 1)} style={[ui.stepperButton, quantite >= QUANTITE_MAX && ui.disabled]}>
                  <Text style={ui.stepperButtonText}>+</Text>
                </Pressable>
              </View>
            </View>

            {/* Flocage */}
            {flocable ? (
              <View style={styles.flocageCard}>
                <View style={ui.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.blockTitle}>Flocage personnalisé</Text>
                    <Text style={ui.muted}>Nom et numéro au dos · +{formatPrix(prixFlocage)} / maillot</Text>
                  </View>
                  <Switch
                    accessibilityLabel="Ajouter un flocage"
                    onValueChange={setAvecFlocage}
                    thumbColor={couleurs.carte}
                    trackColor={{ false: couleurs.bordureForte, true: couleurs.accent }}
                    value={avecFlocage}
                  />
                </View>
                {avecFlocage ? (
                  <View style={styles.flocageForm}>
                    <View style={styles.flocagePreview}>
                      <Text style={styles.previewName}>{texteFlocage.trim().toUpperCase() || 'TON NOM'}</Text>
                      <Text style={styles.previewNumber}>{numeroFlocage || '10'}</Text>
                    </View>
                    <View style={styles.field}>
                      <Text style={ui.fieldLabel}>Nom ({FLOCAGE_TEXTE_MAX} car. max)</Text>
                      <TextInput autoCapitalize="characters" maxLength={FLOCAGE_TEXTE_MAX} onChangeText={setTexteFlocage} placeholder="ZIDANE" placeholderTextColor={couleurs.attenue} style={ui.input} value={texteFlocage} />
                    </View>
                    <View style={styles.field}>
                      <Text style={ui.fieldLabel}>Numéro (0 à 99)</Text>
                      <TextInput keyboardType="number-pad" maxLength={2} onChangeText={(value) => setNumeroFlocage(value.replace(/\D/g, ''))} placeholder="10" placeholderTextColor={couleurs.attenue} style={ui.input} value={numeroFlocage} />
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}

            {/* Caractéristiques */}
            {specs.length > 0 ? (
              <View style={styles.specsGrid}>
                {specs.map((spec) => (
                  <View key={spec.label} style={styles.specBox}>
                    <Text style={styles.specLabel}>{spec.label}</Text>
                    <Text style={styles.specValue}>{spec.value}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {actionError ? (
              <View style={[ui.notice, ui.noticeError]}>
                <Text style={ui.noticeErrorText}>{actionError}</Text>
              </View>
            ) : null}

            <RecommandationsSection productId={produit.id} />
          </View>
        ) : null}
      </ScrollView>

      {produit ? (
        <View style={styles.addBar}>
          <View>
            <Text style={ui.totalLabel}>Total</Text>
            <Text style={styles.addTotal}>{formatPrix(total)}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={busy || produit.statut !== 'ACTIF'}
            onPress={() => void ajouter()}
            style={({ pressed }) => [ui.primaryAction, styles.addBtn, pressed && ui.pressed, (busy || produit.statut !== 'ACTIF') && ui.disabled]}
          >
            {busy ? <ActivityIndicator color={couleurs.accentTexte} /> : <Text style={ui.primaryActionText}>Ajouter au panier</Text>}
          </Pressable>
        </View>
      ) : null}

      <TabBar />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: couleurs.fond },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: couleurs.fond },
  content: { paddingBottom: 20 },
  hero: { height: 300, backgroundColor: couleurs.inputFond, position: 'relative' },
  heroImage: { width: '100%', height: '100%' },
  heroFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  heroFallbackText: { color: couleurs.attenue, fontSize: 20, fontWeight: '900', letterSpacing: 1, textAlign: 'center' },
  heroBtn: { position: 'absolute', top: 14, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  heroBack: { left: 14 },
  heroHeart: { right: 14 },
  promoBadge: { position: 'absolute', top: 16, right: 64, backgroundColor: couleurs.accent, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  promoPill: { backgroundColor: couleurs.accent, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  promoText: { color: couleurs.accentTexte, fontSize: 12, fontWeight: '900' },
  body: { padding: 16, gap: 10 },
  eyebrow: { color: couleurs.attenue, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  title: { color: couleurs.encre, fontSize: 26, fontWeight: '900', letterSpacing: 0.3 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  price: { color: couleurs.vert, fontSize: 30, fontWeight: '900' },
  oldPrice: { color: couleurs.attenue, fontSize: 17, textDecorationLine: 'line-through' },
  colors: { color: couleurs.attenue, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  description: { color: couleurs.texte, fontSize: 14, lineHeight: 21 },
  sizeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  blockTitle: { color: couleurs.encre, fontSize: 16, fontWeight: '800' },
  sizeHint: { color: couleurs.danger, fontSize: 12, fontWeight: '700' },
  sizes: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  size: { minWidth: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: couleurs.inputFond, borderColor: couleurs.bordure, borderRadius: 12, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 12 },
  sizeSelected: { backgroundColor: couleurs.accent, borderColor: couleurs.accent },
  sizeOut: { opacity: 0.4 },
  sizeText: { color: couleurs.encre, fontSize: 15, fontWeight: '800' },
  sizeTextSelected: { color: couleurs.accentTexte },
  sizeTextOut: { textDecorationLine: 'line-through' },
  sizeDot: { position: 'absolute', top: 6, right: 6, width: 6, height: 6, borderRadius: 3, backgroundColor: couleurs.accent },
  qtyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  flocageCard: { backgroundColor: couleurs.carte, borderRadius: 14, borderWidth: 1, borderColor: couleurs.bordure, padding: 14, gap: 10, marginTop: 6 },
  flocageForm: { gap: 14, marginTop: 6 },
  flocagePreview: { alignItems: 'center', alignSelf: 'center', backgroundColor: couleurs.inputFond, borderRadius: 18, paddingHorizontal: 34, paddingVertical: 18, minWidth: 200 },
  previewName: { color: couleurs.encre, fontSize: 18, fontWeight: '900', letterSpacing: 2 },
  previewNumber: { color: couleurs.accent, fontSize: 54, fontWeight: '900', lineHeight: 60 },
  field: { gap: 7 },
  specsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10, marginTop: 8 },
  specBox: { width: '48%', backgroundColor: couleurs.inputFond, borderRadius: 12, padding: 12, gap: 4 },
  specLabel: { color: couleurs.attenue, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  specValue: { color: couleurs.encre, fontSize: 14, fontWeight: '800' },
  addBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, backgroundColor: couleurs.carte, borderTopColor: couleurs.bordure, borderTopWidth: 1, paddingHorizontal: 16, paddingVertical: 12 },
  addTotal: { color: couleurs.encre, fontSize: 20, fontWeight: '900' },
  addBtn: { flex: 1, maxWidth: 220 },
});
