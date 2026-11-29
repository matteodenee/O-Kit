import { Feather } from '@expo/vector-icons';
import { type Href, usePathname, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { couleurs } from '../commande/ui';
import { useBadges } from '../state/BadgesProvider';

type TabKey = 'accueil' | 'recherche' | 'wishlist' | 'panier' | 'compte';

type TabDef = {
  key: TabKey;
  label: string;
  icon: keyof typeof Feather.glyphMap;
  href: string;
  /** Préfixes de chemin qui activent cet onglet. */
  match: string[];
};

const TABS: TabDef[] = [
  { key: 'accueil', label: 'Accueil', icon: 'home', href: '/catalogue', match: ['/catalogue', '/produit'] },
  { key: 'recherche', label: 'Recherche', icon: 'search', href: '/recherche', match: ['/recherche'] },
  { key: 'wishlist', label: 'Wishlist', icon: 'heart', href: '/wishlist', match: ['/wishlist'] },
  { key: 'panier', label: 'Panier', icon: 'shopping-bag', href: '/panier', match: ['/panier', '/validation', '/paiement'] },
  { key: 'compte', label: 'Compte', icon: 'user', href: '/compte', match: ['/compte', '/commandes', '/addresses'] },
];

/** Barre d'onglets inférieure, présente sur les écrans principaux. Les compteurs sont globaux. */
export function TabBar() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { cartCount, wishlistCount } = useBadges();

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {TABS.map((tab) => {
        const active = tab.match.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}`));
        const count = tab.key === 'wishlist' ? wishlistCount : tab.key === 'panier' ? cartCount : 0;
        const color = active ? couleurs.accent : couleurs.attenue;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={tab.label}
            onPress={() => router.navigate(tab.href as Href)}
            style={styles.item}
          >
            <View>
              <Feather name={tab.icon} size={22} color={color} />
              {count > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{count > 9 ? '9+' : count}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.label, { color }]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: couleurs.carte,
    borderTopColor: couleurs.bordure,
    borderTopWidth: 1,
    paddingTop: 10,
    paddingHorizontal: 6,
  },
  item: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 2 },
  label: { fontSize: 11, fontWeight: '700' },
  badge: {
    position: 'absolute',
    top: -6,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    backgroundColor: couleurs.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: couleurs.accentTexte, fontSize: 10, fontWeight: '900' },
});
