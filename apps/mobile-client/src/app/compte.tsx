import { useEffect, useState } from 'react';
import { Feather } from '@expo/vector-icons';
import { type Href, Link, Redirect, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Commande, getCommandes } from '../api/commande';
import { getCurrentUserProfile, UserProfile } from '../api/userProfile';
import { useAuth } from '../auth/AuthProvider';
import { couleurs, formatDate, formatPrix, libelleStatut, styleStatut } from '../commande/ui';
import { TabBar } from '../components/TabBar';
import { ThemeToggle } from '../components/ThemeToggle';

type Onglet = 'commandes' | 'profil' | 'securite';

function initiales(profil: UserProfile | null) {
  const a = profil?.firstName?.trim()?.[0] ?? '';
  const b = profil?.lastName?.trim()?.[0] ?? '';
  return (a + b).toUpperCase() || 'OK';
}

export default function CompteScreen() {
  const router = useRouter();
  const { accessToken, authenticatedFetch, isReady, logout } = useAuth();
  const [profil, setProfil] = useState<UserProfile | null>(null);
  const [commandes, setCommandes] = useState<Commande[]>([]);
  const [loading, setLoading] = useState(true);
  const [onglet, setOnglet] = useState<Onglet>('commandes');

  useEffect(() => {
    if (!isReady || !accessToken) return;
    let active = true;
    (async () => {
      try {
        const [p, c] = await Promise.all([
          getCurrentUserProfile(authenticatedFetch).catch(() => null),
          getCommandes(authenticatedFetch).catch(() => [] as Commande[]),
        ]);
        if (!active) return;
        setProfil(p);
        setCommandes(c);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [accessToken, authenticatedFetch, isReady]);

  if (!isReady) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={couleurs.accent} size="large" />
      </View>
    );
  }
  if (!accessToken) return <Redirect href="/" />;

  const nom = profil ? `${profil.firstName} ${profil.lastName}`.trim() : 'Mon compte';

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topbar}>
          <Text style={styles.title}>MON COMPTE</Text>
          <View style={styles.topbarRight}>
            <ThemeToggle />
            <Pressable accessibilityRole="button" onPress={() => void logout()} style={styles.logoutBtn}>
              <Feather name="log-out" size={14} color={couleurs.texte} />
              <Text style={styles.logoutText}>Déconnexion</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.userCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initiales(profil)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.userName} numberOfLines={1}>{nom.toUpperCase()}</Text>
            {profil?.email ? <Text style={styles.userEmail} numberOfLines={1}>{profil.email}</Text> : null}
          </View>
        </View>

        <Link asChild href="/assistant">
          <Pressable accessibilityRole="link" style={styles.assistantCard}>
            <View style={styles.assistantIcon}>
              <Feather name="message-circle" size={20} color={couleurs.accentTexte} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.assistantTitle}>Assistant O’Kit</Text>
              <Text style={styles.assistantText}>Une question sur une commande, une taille ou un flocage ?</Text>
            </View>
            <Feather name="chevron-right" size={18} color={couleurs.attenue} />
          </Pressable>
        </Link>

        <View style={styles.tabs}>
          <TabButton icon="shopping-bag" label="Commandes" active={onglet === 'commandes'} onPress={() => setOnglet('commandes')} />
          <TabButton icon="user" label="Profil" active={onglet === 'profil'} onPress={() => setOnglet('profil')} />
          <TabButton icon="lock" label="Sécurité" active={onglet === 'securite'} onPress={() => setOnglet('securite')} />
        </View>

        {loading ? (
          <View style={styles.statePanel}>
            <ActivityIndicator color={couleurs.accent} />
          </View>
        ) : onglet === 'commandes' ? (
          commandes.length === 0 ? (
            <View style={styles.statePanel}>
              <Text style={styles.stateTitle}>Aucune commande</Text>
              <Text style={styles.stateText}>Tes commandes apparaîtront ici.</Text>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {commandes.map((commande) => {
                const badge = styleStatut(commande.statut);
                return (
                  <Pressable
                    key={commande.idCommande}
                    accessibilityRole="button"
                    onPress={() => router.navigate(`/commandes/${commande.idCommande}` as Href)}
                    style={styles.orderCard}
                  >
                    <View style={styles.orderTop}>
                      <Text style={styles.orderId}>OK-{commande.idCommande}</Text>
                      <View style={[styles.badge, { backgroundColor: badge.backgroundColor }]}>
                        <Text style={[styles.badgeText, { color: badge.color }]}>{libelleStatut[commande.statut]}</Text>
                      </View>
                    </View>
                    <View style={styles.orderBottom}>
                      <Text style={styles.orderDate}>{formatDate(commande.dateCommande)}</Text>
                      <Text style={styles.orderTotal}>{formatPrix(commande.totalTtc)}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )
        ) : onglet === 'profil' ? (
          <View style={styles.panel}>
            <InfoRow label="Prénom" value={profil?.firstName} />
            <InfoRow label="Nom" value={profil?.lastName} />
            <InfoRow label="E-mail" value={profil?.email ?? undefined} />
            <InfoRow label="Téléphone" value={profil?.phoneNumber} />
            <InfoRow label="Date de naissance" value={profil?.birthDate ? formatDate(profil.birthDate) : undefined} />
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/?profile=1' as Href)} style={styles.secondaryBtn}>
              <Feather name="edit-2" size={14} color={couleurs.encre} />
              <Text style={styles.secondaryBtnText}>Modifier mon profil</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/addresses' as Href)} style={styles.secondaryBtn}>
              <Feather name="map-pin" size={14} color={couleurs.encre} />
              <Text style={styles.secondaryBtnText}>Mes adresses de livraison</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.panel}>
            <Text style={styles.stateText}>
              Ton identité et ton mot de passe sont gérés de façon sécurisée par le compte O’kit (Keycloak). La
              connexion est chiffrée (PKCE).
            </Text>
            <Pressable accessibilityRole="button" onPress={() => void logout()} style={styles.dangerBtn}>
              <Feather name="log-out" size={15} color="#fff" />
              <Text style={styles.dangerBtnText}>Se déconnecter</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>

      <TabBar />
    </View>
  );
}

function TabButton({ icon, label, active, onPress }: { icon: keyof typeof Feather.glyphMap; label: string; active: boolean; onPress: () => void }) {
  const color = active ? couleurs.accentTexte : couleurs.texte;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.tabBtn, active && styles.tabBtnActive]}>
      <Feather name={icon} size={14} color={color} />
      <Text style={[styles.tabBtnText, { color }]}>{label}</Text>
    </Pressable>
  );
}

function InfoRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value && value.length > 0 ? value : '—'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: couleurs.fond },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: couleurs.fond },
  content: { padding: 16, gap: 14, paddingBottom: 24 },
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topbarRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: couleurs.encre, fontSize: 22, fontWeight: '900', letterSpacing: 0.5 },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: couleurs.inputFond, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  logoutText: { color: couleurs.texte, fontSize: 12, fontWeight: '800' },
  userCard: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: couleurs.carte, borderRadius: 16, borderWidth: 1, borderColor: couleurs.bordure, padding: 14 },
  avatar: { width: 52, height: 52, borderRadius: 14, backgroundColor: couleurs.accent, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: couleurs.accentTexte, fontSize: 18, fontWeight: '900' },
  userName: { color: couleurs.encre, fontSize: 16, fontWeight: '900', letterSpacing: 0.3 },
  userEmail: { color: couleurs.attenue, fontSize: 13, marginTop: 2 },
  assistantCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: couleurs.carte, borderRadius: 16, borderWidth: 1, borderColor: couleurs.bordure, padding: 14 },
  assistantIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: couleurs.accent, alignItems: 'center', justifyContent: 'center' },
  assistantTitle: { color: couleurs.encre, fontSize: 15, fontWeight: '900' },
  assistantText: { color: couleurs.attenue, fontSize: 13, marginTop: 2 },
  tabs: { flexDirection: 'row', gap: 8, backgroundColor: couleurs.inputFond, borderRadius: 12, padding: 5 },
  tabBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 9 },
  tabBtnActive: { backgroundColor: couleurs.accent },
  tabBtnText: { fontSize: 13, fontWeight: '800' },
  statePanel: { backgroundColor: couleurs.carte, borderRadius: 16, borderWidth: 1, borderColor: couleurs.bordure, padding: 24, alignItems: 'center', gap: 10 },
  stateTitle: { color: couleurs.encre, fontSize: 18, fontWeight: '800' },
  stateText: { color: couleurs.attenue, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  orderCard: { backgroundColor: couleurs.carte, borderRadius: 14, borderWidth: 1, borderColor: couleurs.bordure, padding: 14, gap: 10 },
  orderTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  orderId: { color: couleurs.vert, fontSize: 14, fontWeight: '900' },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.4 },
  orderBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  orderDate: { color: couleurs.attenue, fontSize: 13 },
  orderTotal: { color: couleurs.encre, fontSize: 15, fontWeight: '900' },
  panel: { backgroundColor: couleurs.carte, borderRadius: 16, borderWidth: 1, borderColor: couleurs.bordure, padding: 16, gap: 12 },
  infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  infoLabel: { color: couleurs.attenue, fontSize: 13, fontWeight: '700' },
  infoValue: { color: couleurs.encre, fontSize: 14, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  secondaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: couleurs.bordureForte, borderRadius: 12, paddingVertical: 12 },
  secondaryBtnText: { color: couleurs.encre, fontSize: 14, fontWeight: '800' },
  dangerBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: couleurs.danger, borderRadius: 12, paddingVertical: 13 },
  dangerBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
});
