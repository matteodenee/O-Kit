import { Feather } from '@expo/vector-icons';
import { Redirect, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { annulerCommande, annulerLigne, Commande, getCommande, StatutCommande } from '../../api/commande';
import { useAuth } from '../../auth/AuthProvider';
import { BoutonLien } from '../../commande/BoutonLien';
import { LigneArticle, Totaux } from '../../commande/LigneArticle';
import { TabBar } from '../../components/TabBar';
import {
  couleurs,
  estAnnulable,
  formatDate,
  libelleStatut,
  styleStatut,
  ui,
} from '../../commande/ui';

/** Ce que l'utilisateur est en train de confirmer : toute la commande ou une ligne. */
type Confirmation = { type: 'commande' } | { type: 'ligne'; idLigne: number } | null;

/** Frise de suivi : les 4 états visibles côté acheteur après paiement. */
const SUIVI_ETAPES: { statut: StatutCommande; label: string }[] = [
  { statut: 'CONFIRMEE', label: 'Reçue' },
  { statut: 'EN_PREPARATION', label: 'Préparation' },
  { statut: 'EXPEDIEE', label: 'Expédiée' },
  { statut: 'LIVREE', label: 'Livrée' },
];
const SUIVI_ORDRE = SUIVI_ETAPES.map((e) => e.statut);

export default function CommandeDetailScreen() {
  const { id, confirmee, paiement } = useLocalSearchParams<{
    id: string;
    confirmee?: string;
    paiement?: string;
  }>();
  const idCommande = Number(id);
  const { accessToken, authenticatedFetch, isReady } = useAuth();

  const [commande, setCommande] = useState<Commande | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation>(null);
  // Bandeau « commande confirmée » (?confirmee=1). Le retour de paiement (?paiement=envoye)
  // est géré à part, en toast éphémère en bas d'écran (voir ToastPaiement plus bas).
  const [message, setMessage] = useState<string | null>(
    confirmee === '1' ? 'Merci ! Ta commande est confirmée.' : null
  );
  const [error, setError] = useState<string | null>(null);

  const [refreshing, setRefreshing] = useState(false);

  // Le vendeur peut faire évoluer le statut à tout moment : on recharge à chaque retour sur l'écran
  // et toutes les 30 s tant qu'il est affiché, plus le geste « tirer pour actualiser ».
  const recharger = useCallback(async () => {
    try {
      setCommande(await getCommande(authenticatedFetch, idCommande));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Cette commande est indisponible.');
    } finally {
      setLoading(false);
    }
  }, [authenticatedFetch, idCommande]);

  useFocusEffect(
    useCallback(() => {
      if (!isReady || !accessToken || !Number.isFinite(idCommande)) return;
      void recharger();
      const timer = setInterval(() => void recharger(), 30_000);
      return () => clearInterval(timer);
    }, [accessToken, idCommande, isReady, recharger])
  );

  async function actualiser() {
    setRefreshing(true);
    await recharger();
    setRefreshing(false);
  }

  if (!isReady) {
    return (
      <View style={ui.loadingPage}>
        <ActivityIndicator color={couleurs.accent} size="large" />
      </View>
    );
  }

  if (!accessToken) {
    return <Redirect href="/" />;
  }

  async function confirmer() {
    if (!confirmation || !commande) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const etaitPayee = commande.statut !== 'EN_ATTENTE_PAIEMENT';
      if (confirmation.type === 'commande') {
        setCommande(await annulerCommande(authenticatedFetch, commande.idCommande));
        setMessage(
          etaitPayee
            ? 'Ta commande est annulée. Le remboursement est en cours.'
            : 'Ta commande est abandonnée. Aucun montant n’a été débité.',
        );
      } else {
        setCommande(await annulerLigne(authenticatedFetch, commande.idCommande, confirmation.idLigne));
        setMessage(
          etaitPayee
            ? 'L’article est annulé. Le remboursement est en cours.'
            : 'L’article est retiré. Aucun montant n’a été débité.',
        );
      }
      setConfirmation(null);
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "L'annulation a échoué.");
    } finally {
      setBusy(false);
    }
  }

  const annulable = commande ? estAnnulable(commande.statut) : false;
  // Avant paiement, l'annulation est un simple abandon : rien n'a été débité, donc rien à rembourser.
  const payee = commande ? commande.statut !== 'EN_ATTENTE_PAIEMENT' : false;
  const nbLignesActives = commande?.lignes.filter((l) => l.statut === 'ACTIVE').length ?? 0;

  const boiteConfirmation = (texte: string) => (
    <View style={ui.confirmBox}>
      <Text style={ui.confirmText}>{texte}</Text>
      <View style={ui.inlineActions}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setConfirmation(null)} style={ui.secondarySmall}>
          <Text style={ui.secondarySmallText}>Garder</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void confirmer()}
          style={[ui.dangerSmall, busy && ui.disabled]}
        >
          <Text style={ui.dangerSmallText}>{busy ? 'Annulation…' : 'Confirmer l’annulation'}</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={ui.page}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void actualiser()} />}
      >
      <View style={ui.container}>
        <View style={ui.header}>
          <View style={ui.headerCopy}>
            <Text style={ui.eyebrow}>MES COMMANDES</Text>
            <Text style={ui.title}>Commande n° {Number.isFinite(idCommande) ? idCommande : ''}</Text>
            {commande ? (
              <Text style={ui.subtitle}>Passée le {formatDate(commande.dateCommande)}</Text>
            ) : null}
          </View>
          <View style={ui.headerActions}>
            <BoutonLien href="/commandes" label="Mes commandes" />
            <BoutonLien href="/catalogue" label="Catalogue" variante="accent" />
          </View>
        </View>

        {message ? (
          <View style={[ui.notice, ui.noticeSuccess]}>
            <Text style={ui.noticeSuccessText}>{message}</Text>
          </View>
        ) : null}
        {error ? (
          <View style={[ui.notice, ui.noticeError]}>
            <Text style={ui.noticeErrorText}>{error}</Text>
          </View>
        ) : null}

        {loading ? (
          <View style={ui.loadingBlock}>
            <ActivityIndicator color={couleurs.accent} />
            <Text style={ui.muted}>Chargement de la commande…</Text>
          </View>
        ) : null}

        {commande ? (
          <View style={styles.layout}>
            <View style={[ui.card, styles.suivi]}>
              <View style={ui.row}>
                <Text style={ui.sectionTitle}>Suivi</Text>
                <Text style={[ui.badge, styleStatut(commande.statut)]}>
                  {(libelleStatut[commande.statut] ?? commande.statut).toUpperCase()}
                </Text>
              </View>
              {commande.statut === 'ANNULEE' ? (
                <Text style={[ui.dangerText, styles.suiviNote]}>Commande annulée{payee ? ' — remboursement en cours.' : '.'}</Text>
              ) : commande.statut === 'EN_ATTENTE_PAIEMENT' || commande.statut === 'PANIER' ? (
                <Text style={ui.cardMeta}>En attente de paiement.</Text>
              ) : (
                <View style={styles.steps}>
                  {SUIVI_ETAPES.map((etape, index) => {
                    const idx = SUIVI_ORDRE.indexOf(commande.statut);
                    const done = idx >= index;
                    return (
                      <View key={etape.statut} style={styles.step}>
                        {index > 0 ? <View style={[styles.stepLine, done && styles.stepLineOn]} /> : null}
                        <View style={[styles.stepDot, done && styles.stepDotOn]}>
                          {done ? <Feather name="check" size={12} color={couleurs.accentTexte} /> : <Text style={styles.stepNum}>{index + 1}</Text>}
                        </View>
                        <Text style={[styles.stepLabel, done && styles.stepLabelOn]}>{etape.label}</Text>
                      </View>
                    );
                  })}
                </View>
              )}
              {commande.codeSuiviTransporteur ? (
                <Text style={ui.cardMeta}>Numéro de suivi : {commande.codeSuiviTransporteur}</Text>
              ) : null}
              {commande.adresseLivraison ? (
                <Text style={ui.cardMeta}>
                  Livraison : {commande.adresseLivraison.rue}
                  {commande.adresseLivraison.complement ? `, ${commande.adresseLivraison.complement}` : ''},{' '}
                  {commande.adresseLivraison.codePostal} {commande.adresseLivraison.ville}
                </Text>
              ) : null}
            </View>

            <View style={styles.lignes}>
              {commande.lignes.map((ligne) => {
                const enConfirmation =
                  confirmation?.type === 'ligne' && confirmation.idLigne === ligne.idLigneCommande;
                const peutAnnulerLigne = annulable && ligne.statut === 'ACTIVE' && nbLignesActives > 1;
                return (
                  <LigneArticle key={ligne.idLigneCommande} ligne={ligne}>
                    {peutAnnulerLigne && !enConfirmation ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setConfirmation({ type: 'ligne', idLigne: ligne.idLigneCommande })}
                        style={styles.ligneAction}
                      >
                        <Text style={ui.dangerText}>Annuler cet article</Text>
                      </Pressable>
                    ) : null}
                    {enConfirmation
                      ? boiteConfirmation(
                          payee
                            ? 'Annuler cet article ? Il te sera remboursé.'
                            : 'Retirer cet article ? La commande n’étant pas payée, rien ne sera débité.',
                        )
                      : null}
                  </LigneArticle>
                );
              })}
            </View>

            <Totaux commande={commande} />

            {annulable && confirmation?.type !== 'commande' ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setConfirmation({ type: 'commande' })}
                style={({ pressed }) => [ui.secondaryAction, pressed && ui.pressed]}
              >
                <Text style={ui.dangerText}>Annuler la commande</Text>
              </Pressable>
            ) : null}
            {confirmation?.type === 'commande'
              ? boiteConfirmation(
                  payee
                    ? 'Annuler toute la commande ? Tu seras intégralement remboursé.'
                    : 'Abandonner cette commande ? Elle n’est pas payée, rien ne sera débité.',
                )
              : null}
          </View>
        ) : null}
      </View>
      </ScrollView>
      {/* Retour de paiement : toast en bas qui s'efface tout seul après quelques secondes. */}
      {paiement === 'envoye' ? (
        <ToastPaiement texte=" ✓ Paiement accepté : Veuillez patienter, votre commande est en cours de confirmation." />
      ) : null}
      <TabBar />
    </View>
  );
}

/** Petit toast en bas de l'écran : fondu d'apparition, puis disparition automatique. */
function ToastPaiement({ texte }: { texte: string }) {
  const [opacity] = useState(() => new Animated.Value(0));
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 250, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 400, useNativeDriver: true }).start(
        ({ finished }) => finished && setVisible(false),
      );
    }, 3500);
    return () => clearTimeout(timer);
  }, [opacity]);

  if (!visible) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.toast, { opacity }]}>
      <Text style={styles.toastText}>{texte}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: couleurs.fond },
  layout: { gap: 16 },
  suivi: { gap: 10 },
  suiviNote: { marginTop: 4 },
  steps: { flexDirection: 'row', marginVertical: 6 },
  step: { flex: 1, alignItems: 'center', gap: 6 },
  stepLine: { position: 'absolute', top: 12, right: '50%', width: '100%', height: 2, backgroundColor: couleurs.bordure },
  stepLineOn: { backgroundColor: couleurs.accent },
  stepDot: { width: 26, height: 26, borderRadius: 13, backgroundColor: couleurs.inputFond, borderWidth: 2, borderColor: couleurs.bordure, alignItems: 'center', justifyContent: 'center' },
  stepDotOn: { backgroundColor: couleurs.accent, borderColor: couleurs.accent },
  stepNum: { color: couleurs.attenue, fontSize: 11, fontWeight: '900' },
  stepLabel: { color: couleurs.attenue, fontSize: 11, fontWeight: '700' },
  stepLabelOn: { color: couleurs.encre, fontWeight: '800' },
  lignes: { gap: 14 },
  ligneAction: { marginTop: 14 },
  toast: {
    position: 'absolute',
    bottom: 28,
    alignSelf: 'center',
    width: '92%',
    maxWidth: 460,
    backgroundColor: couleurs.encre,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 6,
  },
  toastText: { color: '#fff', fontSize: 13, fontWeight: '700', lineHeight: 19, textAlign: 'center' },
});
