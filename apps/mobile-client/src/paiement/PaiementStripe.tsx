import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { StripeProvider, useStripe } from '@stripe/stripe-react-native';

import { BoutonLien } from '../commande/BoutonLien';
import { couleurs, ui } from '../commande/ui';

export type PaiementStripeProps = {
  idCommande: number;
  clientSecret: string;
  publishableKey: string;
};

/** Variante native : PaymentSheet Stripe (Android/iOS). */
export default function PaiementStripe({ idCommande, clientSecret, publishableKey }: PaiementStripeProps) {
  return (
    <StripeProvider publishableKey={publishableKey} urlScheme="okit">
      <PaiementInner idCommande={idCommande} clientSecret={clientSecret} />
    </StripeProvider>
  );
}

/** Feuille de paiement Stripe : init puis présentation. */
function PaiementInner({ idCommande, clientSecret }: { idCommande: number; clientSecret: string }) {
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [prete, setPrete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    initPaymentSheet({
      merchantDisplayName: "O'kit",
      paymentIntentClientSecret: clientSecret,
      returnURL: 'okit://stripe-redirect',
    }).then(({ error }) => {
      if (!active) return;
      if (error) setMessage(error.message);
      else setPrete(true);
    });
    return () => {
      active = false;
    };
  }, [clientSecret, initPaymentSheet]);

  const payer = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    const { error } = await presentPaymentSheet();
    setBusy(false);
    if (error) {
      // "Canceled" = l'acheteur a fermé la feuille ; sinon carte refusée / erreur.
      setMessage(error.code === 'Canceled' ? 'Paiement annulé.' : error.message);
      return;
    }
    // Paiement envoyé : la confirmation définitive vient du webhook (serveur).
    router.replace(`/confirmation/${idCommande}`);
  }, [idCommande, presentPaymentSheet]);

  return (
    <View style={ui.loadingPage}>
      <View style={styles.cadre}>
        <Text style={ui.eyebrow}>PAIEMENT</Text>
        <Text style={ui.title}>Régler ma commande</Text>
        <Text style={ui.subtitle}>Paiement sécurisé par carte via Stripe.</Text>

        {message ? (
          <View style={[ui.notice, ui.noticeError]}>
            <Text style={ui.noticeErrorText}>{message}</Text>
          </View>
        ) : null}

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
  );
}

const styles = StyleSheet.create({
  cadre: { gap: 16, maxWidth: 460, width: '100%', paddingHorizontal: 20 },
  bouton: {
    backgroundColor: couleurs.accent,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  boutonTexte: { color: couleurs.accentTexte, fontSize: 16, fontWeight: '800' },
});
