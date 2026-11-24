import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { StripeProvider, useStripe } from '@stripe/stripe-react-native';

import { creerIntention, Intention } from '../../api/paiement';
import { useAuth } from '../../auth/AuthProvider';
import { BoutonLien } from '../../commande/BoutonLien';
import { couleurs, ui } from '../../commande/ui';

/** Point d'entrée : charge l'intention, puis délègue la feuille de paiement à PaiementInner. */
export default function PaiementScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const idCommande = Number(id);
  const { accessToken, authenticatedFetch, isReady } = useAuth();

  const [intention, setIntention] = useState<Intention | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isReady || !accessToken || !Number.isFinite(idCommande)) return;
    let active = true;
    creerIntention(authenticatedFetch, idCommande)
      .then((i) => active && setIntention(i))
      .catch((e: unknown) => active && setError(e instanceof Error ? e.message : 'Paiement indisponible.'));
    return () => {
      active = false;
    };
  }, [accessToken, authenticatedFetch, idCommande, isReady]);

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

  // La PaymentSheet est native : sur le web, on invite à finaliser sur mobile.
  if (Platform.OS === 'web') {
    return (
      <Cadre>
        <Text style={ui.title}>Paiement</Text>
        <Text style={ui.muted}>
          Le paiement par carte se finalise dans l’application mobile O’kit. Ta commande #{idCommande} est
          enregistrée et t’attend.
        </Text>
        <BoutonLien href={`/commandes/${idCommande}`} label="Voir ma commande" variante="accent" />
      </Cadre>
    );
  }

  if (error) {
    return (
      <Cadre>
        <Text style={ui.title}>Paiement</Text>
        <View style={[ui.notice, ui.noticeError]}>
          <Text style={ui.noticeErrorText}>{error}</Text>
        </View>
        <BoutonLien href={`/commandes/${idCommande}`} label="Voir ma commande" />
      </Cadre>
    );
  }

  if (!intention) {
    return (
      <Cadre>
        <ActivityIndicator color={couleurs.accent} />
        <Text style={ui.muted}>Préparation du paiement…</Text>
      </Cadre>
    );
  }

  return (
    <StripeProvider publishableKey={intention.publishableKey} urlScheme="okit">
      <PaiementInner idCommande={idCommande} clientSecret={intention.clientSecret} />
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
    router.replace(`/commandes/${idCommande}?paiement=envoye`);
  }, [idCommande, presentPaymentSheet]);

  return (
    <Cadre>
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
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.boutonTexte}>Payer par carte</Text>
        )}
      </Pressable>

      <BoutonLien href={`/commandes/${idCommande}`} label="Payer plus tard" variante="texte" />
    </Cadre>
  );
}

function Cadre({ children }: { children: React.ReactNode }) {
  return (
    <View style={ui.loadingPage}>
      <View style={styles.cadre}>{children}</View>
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
  boutonTexte: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
