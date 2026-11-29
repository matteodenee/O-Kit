import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';

import { BoutonLien } from '../commande/BoutonLien';
import { couleurs, ui } from '../commande/ui';

export type PaiementStripeProps = {
  idCommande: number;
  clientSecret: string;
  publishableKey: string;
};

/**
 * Variante web : la PaymentSheet native (`@stripe/stripe-react-native`) n'existe pas
 * dans un navigateur. On utilise Stripe.js + Payment Element, qui parle au MÊME backend
 * (même intention, même webhook `payment.succeeded`) et accepte les cartes de test Stripe.
 */
export default function PaiementStripe({ idCommande, clientSecret, publishableKey }: PaiementStripeProps) {
  // loadStripe met déjà en cache en interne ; on mémorise quand même par clé publique.
  const stripePromise = useMemo(() => loadStripe(publishableKey), [publishableKey]);
  return (
    <Elements stripe={stripePromise} options={{ clientSecret }}>
      <PaiementInner idCommande={idCommande} />
    </Elements>
  );
}

/** Formulaire de carte Stripe (Payment Element) + confirmation. */
function PaiementInner({ idCommande }: { idCommande: number }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const payer = useCallback(async () => {
    if (!stripe || !elements) return;
    setBusy(true);
    setMessage(null);
    // `redirect: 'if_required'` : les cartes de test sans 3-D Secure se résolvent ici même,
    // sans redirection ; une carte avec authentification ouvrira la modale Stripe.
    const { error } = await stripe.confirmPayment({ elements, redirect: 'if_required' });
    setBusy(false);
    if (error) {
      // Carte refusée, champ invalide, ou authentification annulée.
      setMessage(error.message ?? 'Paiement refusé.');
      return;
    }
    // Paiement envoyé : la confirmation définitive vient du webhook (serveur), comme en natif.
    router.replace(`/confirmation/${idCommande}`);
  }, [stripe, elements, idCommande]);

  const prete = !!stripe && !!elements;

  // Le formulaire Stripe (iframe) défile dans la zone du haut ; le bouton « Payer »
  // est épinglé en bas, toujours visible quel que soit le mode de paiement choisi.
  return (
    <View style={styles.page}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <View style={styles.cadre}>
          <Text style={ui.eyebrow}>PAIEMENT</Text>
          <Text style={ui.title}>Régler ma commande</Text>
          <Text style={ui.subtitle}>Paiement sécurisé par carte via Stripe.</Text>

          {message ? (
            <View style={[ui.notice, ui.noticeError]}>
              <Text style={ui.noticeErrorText}>{message}</Text>
            </View>
          ) : null}

          <View style={styles.carte}>
            <PaymentElement />
          </View>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.cadre}>
          <Pressable
            accessibilityRole="button"
            disabled={!prete || busy}
            onPress={() => void payer()}
            style={[styles.bouton, (!prete || busy) && ui.disabled]}
          >
            {busy ? (
              <ActivityIndicator color={couleurs.accentTexte} />
            ) : (
              <Text style={styles.boutonTexte}>Payer par carte</Text>
            )}
          </Pressable>

          <BoutonLien href={`/commandes/${idCommande}`} label="Payer plus tard" variante="texte" />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: couleurs.fond },
  scroll: { flex: 1 },
  // Aligné en haut (pas de centrage) pour que tout le formulaire reste atteignable au défilement.
  scrollContent: { flexGrow: 1, alignItems: 'center', paddingTop: 48, paddingBottom: 24 },
  cadre: { gap: 16, maxWidth: 460, width: '100%', paddingHorizontal: 20 },
  carte: { marginVertical: 4 },
  // Barre d'action épinglée en bas : le bouton reste visible même quand le formulaire grandit.
  footer: {
    alignItems: 'center',
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: couleurs.bordure,
    backgroundColor: couleurs.fond,
  },
  bouton: {
    backgroundColor: couleurs.accent,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  boutonTexte: { color: couleurs.accentTexte, fontSize: 16, fontWeight: '800' },
});
