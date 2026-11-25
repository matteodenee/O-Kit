import { Redirect, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { annulerCommande, annulerLigne, Commande, getCommande } from '../../api/commande';
import { useAuth } from '../../auth/AuthProvider';
import { BoutonLien } from '../../commande/BoutonLien';
import { LigneArticle, Totaux } from '../../commande/LigneArticle';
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

export default function CommandeDetailScreen() {
  const { id, confirmee } = useLocalSearchParams<{ id: string; confirmee?: string }>();
  const idCommande = Number(id);
  const { accessToken, authenticatedFetch, isReady } = useAuth();

  const [commande, setCommande] = useState<Commande | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation>(null);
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
  );
}

const styles = StyleSheet.create({
  layout: { gap: 16 },
  suivi: { gap: 8 },
  lignes: { gap: 14 },
  ligneAction: { marginTop: 14 },
});
