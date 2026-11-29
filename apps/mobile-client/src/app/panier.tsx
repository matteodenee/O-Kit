import { Feather } from '@expo/vector-icons';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getProductPhotos } from '../api/catalogue';
import { Commande, getPanier, modifierQuantite, QUANTITE_MAX, supprimerLigne } from '../api/commande';
import { useAuth } from '../auth/AuthProvider';
import { LigneArticle } from '../commande/LigneArticle';
import { couleurs, formatPrix, ui } from '../commande/ui';
import { TabBar } from '../components/TabBar';
import { useBadges } from '../state/BadgesProvider';

export default function PanierScreen() {
  const { accessToken, authenticatedFetch, isReady } = useAuth();
  const { setCartCount } = useBadges();
  const [panier, setPanier] = useState<Commande | null>(null);
  const [photos, setPhotos] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyLigne, setBusyLigne] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Recharge à chaque affichage de l'écran (ex. retour depuis une fiche produit)
  useFocusEffect(
    useCallback(() => {
      if (!isReady || !accessToken) return;
      let active = true;
      setError(null);
      void getProductPhotos(authenticatedFetch).then((p) => {
        if (active) setPhotos(p);
      });
      getPanier(authenticatedFetch)
        .then((loaded) => {
          if (!active) return;
          setPanier(loaded);
          setCartCount(loaded.lignes.reduce((total, ligne) => total + ligne.quantite, 0));
        })
        .catch((loadError: unknown) => {
          if (active) setError(loadError instanceof Error ? loadError.message : 'Le panier est indisponible.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [accessToken, authenticatedFetch, isReady, setCartCount]),
  );

  async function executer(idLigne: number, action: () => Promise<Commande>) {
    setBusyLigne(idLigne);
    setError(null);
    try {
      const updated = await action();
      setPanier(updated);
      setCartCount(updated.lignes.reduce((total, ligne) => total + ligne.quantite, 0));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Le panier n’a pas pu être modifié.');
    } finally {
      setBusyLigne(null);
    }
  }

  if (!isReady) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={couleurs.accent} size="large" />
      </View>
    );
  }
  if (!accessToken) return <Redirect href="/" />;

  const lignes = panier?.lignes ?? [];
  const nbArticles = lignes.reduce((total, ligne) => total + ligne.quantite, 0);
  const sousTotal = panier ? Number(panier.totalTtc) - Number(panier.fraisLivraison) : 0;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>PANIER ({nbArticles})</Text>

        {error ? (
          <View style={[ui.notice, ui.noticeError]}>
            <Text style={ui.noticeErrorText}>{error}</Text>
          </View>
        ) : null}

        {loading ? (
          <View style={ui.loadingBlock}>
            <ActivityIndicator color={couleurs.accent} />
            <Text style={ui.muted}>Chargement du panier…</Text>
          </View>
        ) : null}

        {!loading && lignes.length === 0 ? (
          <View style={ui.emptyCard}>
            <Text style={ui.emptyTitle}>Ton panier est vide.</Text>
            <Text style={ui.emptyText}>Choisis un maillot dans le catalogue, avec ou sans flocage.</Text>
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/catalogue')} style={[ui.primaryAction, styles.emptyBtn]}>
              <Text style={ui.primaryActionText}>Voir le catalogue</Text>
            </Pressable>
          </View>
        ) : null}

        {lignes.map((ligne) => {
          const busy = busyLigne === ligne.idLigneCommande;
          return (
            <LigneArticle key={ligne.idLigneCommande} ligne={ligne} photoUrl={photos[ligne.idProduit] ?? null}>
              <View style={[ui.row, styles.actions]}>
                <View style={ui.stepper}>
                  <Pressable
                    accessibilityLabel="Diminuer la quantité"
                    disabled={busy || ligne.quantite <= 1}
                    onPress={() => void executer(ligne.idLigneCommande, () => modifierQuantite(authenticatedFetch, ligne.idLigneCommande, ligne.quantite - 1))}
                    style={[ui.stepperButton, (busy || ligne.quantite <= 1) && ui.disabled]}
                  >
                    <Text style={ui.stepperButtonText}>−</Text>
                  </Pressable>
                  <Text style={ui.stepperValue}>{ligne.quantite}</Text>
                  <Pressable
                    accessibilityLabel="Augmenter la quantité"
                    disabled={busy || ligne.quantite >= QUANTITE_MAX}
                    onPress={() => void executer(ligne.idLigneCommande, () => modifierQuantite(authenticatedFetch, ligne.idLigneCommande, ligne.quantite + 1))}
                    style={[ui.stepperButton, (busy || ligne.quantite >= QUANTITE_MAX) && ui.disabled]}
                  >
                    <Text style={ui.stepperButtonText}>+</Text>
                  </Pressable>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Retirer l’article"
                  disabled={busy}
                  onPress={() => void executer(ligne.idLigneCommande, () => supprimerLigne(authenticatedFetch, ligne.idLigneCommande))}
                  style={styles.removeBtn}
                >
                  <Feather name="trash-2" size={16} color={couleurs.danger} />
                  <Text style={ui.dangerText}>Retirer</Text>
                </Pressable>
              </View>
            </LigneArticle>
          );
        })}
      </ScrollView>

      {lignes.length > 0 && panier ? (
        <View style={styles.checkoutBar}>
          <View style={ui.row}>
            <Text style={ui.totalLabel}>Sous-total</Text>
            <Text style={ui.totalValue}>{formatPrix(sousTotal)}</Text>
          </View>
          <View style={[ui.row, styles.totalGap]}>
            <Text style={ui.totalLabel}>Livraison</Text>
            <Text style={ui.totalValue}>{formatPrix(panier.fraisLivraison)}</Text>
          </View>
          <View style={[ui.row, styles.totalGap]}>
            <Text style={ui.grandTotalLabel}>Total</Text>
            <Text style={styles.grandGreen}>{formatPrix(panier.totalTtc)}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.navigate('/validation')}
            style={({ pressed }) => [ui.primaryAction, styles.checkoutBtn, pressed && ui.pressed]}
          >
            <Text style={ui.primaryActionText}>Passer la commande · {formatPrix(panier.totalTtc)}</Text>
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
  content: { padding: 16, gap: 14, paddingBottom: 24 },
  title: { color: couleurs.encre, fontSize: 22, fontWeight: '900', letterSpacing: 0.5 },
  actions: { borderTopColor: couleurs.divider, borderTopWidth: 1, marginTop: 14, paddingTop: 12 },
  removeBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  emptyBtn: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 20 },
  checkoutBar: { backgroundColor: couleurs.carte, borderTopColor: couleurs.bordure, borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8, gap: 4 },
  totalGap: { marginTop: 2 },
  grandGreen: { color: couleurs.vert, fontSize: 22, fontWeight: '900' },
  checkoutBtn: { marginTop: 12 },
});
