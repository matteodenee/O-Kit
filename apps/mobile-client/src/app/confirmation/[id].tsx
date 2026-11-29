import { type Href, Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Commande, getCommande } from '../../api/commande';
import { useAuth } from '../../auth/AuthProvider';
import { couleurs, formatDate, formatPrix, libelleStatut, styleStatut, ui } from '../../commande/ui';

export default function ConfirmationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const idCommande = Number(id);
  const router = useRouter();
  const { accessToken, authenticatedFetch, isReady } = useAuth();
  const [commande, setCommande] = useState<Commande | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isReady || !accessToken || !Number.isFinite(idCommande)) return;
    let active = true;
    getCommande(authenticatedFetch, idCommande)
      .then((c) => active && setCommande(c))
      .catch(() => undefined)
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [accessToken, authenticatedFetch, idCommande, isReady]);

  if (!isReady) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={couleurs.accent} size="large" />
      </View>
    );
  }
  if (!accessToken) return <Redirect href="/" />;

  const badge = commande ? styleStatut(commande.statut) : null;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <Text style={styles.emoji}>🎉</Text>
        <Text style={styles.title}>COMMANDE CONFIRMÉE !</Text>
        <Text style={styles.subtitle}>Merci pour ton achat chez O’kit.</Text>
      </View>

      {loading ? (
        <ActivityIndicator color={couleurs.accent} />
      ) : commande ? (
        <View style={styles.recapCard}>
          <Text style={styles.recapHead}>RÉCAPITULATIF</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Numéro de commande</Text>
            <Text style={styles.orderId}>OK-{commande.idCommande}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Date</Text>
            <Text style={styles.value}>{formatDate(commande.dateCommande) || '—'}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Statut</Text>
            {badge ? (
              <View style={[styles.badge, { backgroundColor: badge.backgroundColor }]}>
                <Text style={[styles.badgeText, { color: badge.color }]}>{libelleStatut[commande.statut]}</Text>
              </View>
            ) : null}
          </View>
          <View style={ui.divider} />
          <View style={styles.row}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>{formatPrix(commande.totalTtc)}</Text>
          </View>
        </View>
      ) : (
        <Text style={styles.subtitle}>Ta commande est enregistrée. Retrouve-la dans « Suivre ma commande ».</Text>
      )}

      <Text style={styles.note}>Le paiement se confirme automatiquement. Tu peux suivre ta commande à tout moment.</Text>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace(`/commandes/${idCommande}` as Href)}
          style={({ pressed }) => [ui.primaryAction, pressed && ui.pressed]}
        >
          <Text style={ui.primaryActionText}>Suivre ma commande</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => router.replace('/catalogue')} style={styles.secondary}>
          <Text style={styles.secondaryText}>Continuer mes achats</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: couleurs.fond },
  content: { flexGrow: 1, backgroundColor: couleurs.fond, padding: 24, justifyContent: 'center', gap: 18 },
  hero: { alignItems: 'center', gap: 8 },
  emoji: { fontSize: 52 },
  title: { color: couleurs.accent, fontSize: 26, fontWeight: '900', letterSpacing: 0.5, textAlign: 'center' },
  subtitle: { color: couleurs.attenue, fontSize: 14, textAlign: 'center' },
  recapCard: { backgroundColor: couleurs.carte, borderRadius: 16, borderWidth: 1, borderColor: couleurs.bordure, padding: 18, gap: 12 },
  recapHead: { color: couleurs.attenue, fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  label: { color: couleurs.texte, fontSize: 14 },
  value: { color: couleurs.encre, fontSize: 14, fontWeight: '700' },
  orderId: { color: couleurs.vert, fontSize: 14, fontWeight: '900' },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.4 },
  totalLabel: { color: couleurs.encre, fontSize: 16, fontWeight: '800' },
  totalValue: { color: couleurs.vert, fontSize: 20, fontWeight: '900' },
  note: { color: couleurs.attenue, fontSize: 12, textAlign: 'center', lineHeight: 18 },
  actions: { gap: 12 },
  secondary: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: couleurs.bordureForte, borderRadius: 13, minHeight: 50 },
  secondaryText: { color: couleurs.encre, fontSize: 15, fontWeight: '800' },
});
