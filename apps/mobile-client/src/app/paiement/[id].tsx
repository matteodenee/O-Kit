import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { creerIntention, Intention } from '../../api/paiement';
import { useAuth } from '../../auth/AuthProvider';
import { BoutonLien } from '../../commande/BoutonLien';
import { couleurs, ui } from '../../commande/ui';
// Résolu par plateforme : PaiementStripe.tsx (natif, PaymentSheet) ou
// PaiementStripe.web.tsx (web, sans module natif Stripe). On n'importe donc jamais
// `@stripe/stripe-react-native` dans cette route -> le bundle web ne casse pas.
import PaiementStripe from '../../paiement/PaiementStripe';

/** Point d'entrée : charge l'intention, puis délègue le rendu à PaiementStripe. */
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

  if (error) {
    return (
      <View style={ui.loadingPage}>
        <View style={styles.cadre}>
          <Text style={ui.title}>Paiement</Text>
          <View style={[ui.notice, ui.noticeError]}>
            <Text style={ui.noticeErrorText}>{error}</Text>
          </View>
          <BoutonLien href={`/commandes/${idCommande}`} label="Voir ma commande" />
        </View>
      </View>
    );
  }

  if (!intention) {
    return (
      <View style={ui.loadingPage}>
        <View style={styles.cadre}>
          <ActivityIndicator color={couleurs.accent} />
          <Text style={ui.muted}>Préparation du paiement…</Text>
        </View>
      </View>
    );
  }

  return (
    <PaiementStripe
      idCommande={idCommande}
      clientSecret={intention.clientSecret}
      publishableKey={intention.publishableKey}
    />
  );
}

const styles = StyleSheet.create({
  cadre: { gap: 16, maxWidth: 460, width: '100%', paddingHorizontal: 20 },
});
