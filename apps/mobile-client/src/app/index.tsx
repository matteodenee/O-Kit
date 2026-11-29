import { Feather } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Link, Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import {
  getCurrentUserProfile,
  saveCurrentUserProfile,
  UserProfile,
  UserProfileInput,
} from '../api/userProfile';
import { useAuth } from '../auth/AuthProvider';
import { couleurs } from '../commande/ui';
import { BirthDateField } from '../components/BirthDateField';

const emptyProfile: UserProfileInput = {
  firstName: '',
  lastName: '',
  phoneNumber: '',
  birthDate: null,
};

type ProfileState = 'idle' | 'loading' | 'missing' | 'saved' | 'error';

export default function HomeScreen() {
  const { profile } = useLocalSearchParams<{ profile?: string }>();
  const { width } = useWindowDimensions();
  const {
    accessToken,
    authenticatedFetch,
    canAuthenticate,
    error: authError,
    isBusy,
    isReady,
    login,
    logout,
    registerAccount,
    user,
  } = useAuth();

  const isWide = width >= 900;

  if (!isReady) {
    return (
      <View style={styles.loadingPage}>
        <ActivityIndicator color={couleurs.accent} size="large" />
        <Text style={styles.muted}>Préparation de ton espace…</Text>
      </View>
    );
  }

  if (accessToken && profile !== '1') {
    return <Redirect href="/catalogue" />;
  }

  if (!accessToken) {
    return (
      <View style={lg.screen}>
        <ScrollView contentContainerStyle={lg.scroll} showsVerticalScrollIndicator={false}>
          <View style={lg.hero}>
            <View style={lg.logoRow}>
              <View style={lg.logoMark}>
                <Text style={lg.logoMarkText}>O’</Text>
              </View>
              <Text style={lg.logo}>O’KIT</Text>
            </View>

            <View style={lg.heroCenter}>
              <Text style={lg.eyebrow}>MAILLOTS DE FOOT · NEUFS & SECONDE MAIN</Text>
              <Text style={lg.title}>LE VESTIAIRE DES PASSIONNÉS</Text>
              <Text style={lg.sub}>
                Les maillots de tes clubs et sélections préférés. Floque ton nom, commande, et suis ta livraison en
                temps réel.
              </Text>
            </View>

            <View style={lg.points}>
              <Point icon="shield" label="Connexion sécurisée Keycloak" />
              <Point icon="truck" label="Suivi de commande en direct" />
            </View>
          </View>

          <View style={lg.actions}>
            {authError ? <Notice tone="error" message={authError} /> : null}
            <Pressable
              accessibilityRole="button"
              disabled={!canAuthenticate || isBusy}
              onPress={() => void login()}
              style={({ pressed }) => [lg.primary, pressed && lg.pressed, (!canAuthenticate || isBusy) && lg.disabled]}
            >
              <Text style={lg.primaryText}>{isBusy ? 'Connexion en cours…' : 'Se connecter'}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={!canAuthenticate || isBusy}
              onPress={() => void registerAccount()}
              style={({ pressed }) => [lg.secondary, pressed && lg.pressed, (!canAuthenticate || isBusy) && lg.disabled]}
            >
              <Text style={lg.secondaryText}>Créer un compte</Text>
            </Pressable>
            <View style={lg.secure}>
              <Feather name="lock" size={13} color={couleurs.attenue} />
              <Text style={lg.secureText}>Connexion chiffrée (PKCE) · O’kit ne voit jamais ton mot de passe.</Text>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={[styles.shell, isWide && styles.shellWide]}>
        <View style={[styles.hero, isWide && styles.heroWide]}>
          <View style={styles.brandRow}>
            <View style={styles.brandMark}>
              <Text style={styles.brandMarkText}>O’</Text>
            </View>
            <Text style={styles.brand}>O’kit</Text>
          </View>

          <View style={styles.heroCopy}>
            <Text style={styles.eyebrow}>LE VESTIAIRE DES PASSIONNÉS</Text>
            <Text style={styles.heroTitle}>Ton maillot. Ton histoire.</Text>
            <Text style={styles.heroText}>
              Connecte-toi pour retrouver ton profil, préparer tes favoris et vivre
              O’kit sur le web comme sur mobile.
            </Text>
          </View>

          <View style={styles.featureRow}>
            <Feature number="01" label="Identité protégée par Keycloak" />
            <Feature number="02" label="Profil stocké dans ton microservice" />
          </View>
        </View>

        <View style={[styles.panel, isWide && styles.panelWide]}>
          <AuthenticatedProfile authenticatedFetch={authenticatedFetch} logout={logout} user={user} />
        </View>
      </View>
    </ScrollView>
  );
}

type AuthenticatedProfileProps = {
  authenticatedFetch: ReturnType<typeof useAuth>['authenticatedFetch'];
  logout: () => Promise<void>;
  user: ReturnType<typeof useAuth>['user'];
};

function AuthenticatedProfile({ authenticatedFetch, logout, user }: AuthenticatedProfileProps) {
  const router = useRouter();
  const [form, setForm] = useState<UserProfileInput>({
    ...emptyProfile,
  });
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileState, setProfileState] = useState<ProfileState>('loading');
  const [profileMessage, setProfileMessage] = useState<string | null>(null);

  const displayName = useMemo(
    () =>
      [profile?.firstName, profile?.lastName]
        .filter(Boolean)
        .join(' ') ||
      user?.preferred_username ||
      user?.email ||
      'Supporter O’kit',
    [profile, user]
  );

  useEffect(() => {
    let active = true;

    getCurrentUserProfile(authenticatedFetch)
      .then((loadedProfile) => {
        if (!active) return;

        if (loadedProfile) {
          setProfile(loadedProfile);
          setForm({
            firstName: loadedProfile.firstName,
            lastName: loadedProfile.lastName,
            phoneNumber: loadedProfile.phoneNumber,
            birthDate: loadedProfile.birthDate,
          });
          setProfileState('saved');
          return;
        }

        setProfileState('missing');
        setProfileMessage('Complète ton profil pour finaliser ton compte O’kit.');
      })
      .catch(async (profileError: unknown) => {
        if (!active) return;
        setProfileState('error');
        setProfileMessage(
          profileError instanceof Error
            ? profileError.message
            : 'Le service utilisateur est indisponible.'
        );
      });

    return () => {
      active = false;
    };
  }, [authenticatedFetch]);

  function updateField<Key extends keyof UserProfileInput>(
    field: Key,
    value: UserProfileInput[Key]
  ) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function saveProfile() {
    if (!form.firstName.trim() || !form.lastName.trim() || !form.phoneNumber.trim()) {
      setProfileState('error');
      setProfileMessage('Prénom, nom et téléphone sont obligatoires.');
      return;
    }

    setProfileState('loading');
    setProfileMessage(null);
    try {
      const savedProfile = await saveCurrentUserProfile(authenticatedFetch, {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phoneNumber: form.phoneNumber.trim(),
        birthDate: form.birthDate || null,
      });
      setProfile(savedProfile);
      setForm({
        firstName: savedProfile.firstName,
        lastName: savedProfile.lastName,
        phoneNumber: savedProfile.phoneNumber,
        birthDate: savedProfile.birthDate,
      });
      setProfileState('saved');
      router.replace('/catalogue');
    } catch (profileError) {
      setProfileState('error');
      setProfileMessage(
        profileError instanceof Error
          ? profileError.message
          : "L'enregistrement est impossible."
      );
    }
  }

  return (
    <View style={styles.panelContent}>
      <View style={styles.profileHeader}>
        <View>
          <Text style={styles.panelEyebrow}>PROFIL CLIENT</Text>
          <Text style={styles.profileName}>{displayName}</Text>
          <Text style={styles.profileEmail}>{profile?.email ?? user?.email}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => void logout()}>
          <Text style={styles.logoutText}>Déconnexion</Text>
        </Pressable>
      </View>

      {profileState === 'loading' ? (
        <View style={styles.inlineLoading}>
          <ActivityIndicator color={couleurs.accent} />
          <Text style={styles.muted}>Synchronisation du profil…</Text>
        </View>
      ) : null}

      <View style={styles.formGrid}>
        <Field
          label="Prénom"
          onChangeText={(value) => updateField('firstName', value)}
          value={form.firstName}
        />
        <Field
          label="Nom"
          onChangeText={(value) => updateField('lastName', value)}
          value={form.lastName}
        />
        <Field
          keyboardType="phone-pad"
          label="Téléphone"
          onChangeText={(value) => updateField('phoneNumber', value)}
          placeholder="+33 6 12 34 56 78"
          value={form.phoneNumber}
        />
        <BirthDateField
          onChange={(value) => updateField('birthDate', value)}
          value={form.birthDate}
        />
      </View>

      {profileMessage ? (
        <Notice
          tone={profileState === 'error' ? 'error' : 'success'}
          message={profileMessage}
        />
      ) : null}

      <Pressable
        accessibilityRole="button"
        disabled={profileState === 'loading'}
        onPress={() => void saveProfile()}
        style={({ pressed }) => [
          styles.primaryButton,
          pressed && styles.buttonPressed,
          profileState === 'loading' && styles.buttonDisabled,
        ]}
      >
        <Text style={styles.primaryButtonText}>Enregistrer mon profil</Text>
      </Pressable>

      <Link asChild href="/catalogue">
        <Pressable
          accessibilityRole="button"
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryButtonText}>Retour au catalogue</Text>
        </Pressable>
      </Link>

      {profile ? (
        <>
          <Link asChild href="/addresses">
            <Pressable
              accessibilityRole="button"
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Gérer mes adresses</Text>
            </Pressable>
          </Link>
          <Link asChild href="/wishlist">
            <Pressable
              accessibilityRole="button"
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Voir mes favoris</Text>
            </Pressable>
          </Link>
        </>
      ) : null}

      <Text style={styles.dataNote}>
        Ton e-mail et ton mot de passe restent gérés par Keycloak. Ton nom, ton prénom
        et les autres informations du profil sont conservés par le service utilisateur.
      </Text>
    </View>
  );
}

function Point({ icon, label }: { icon: keyof typeof Feather.glyphMap; label: string }) {
  return (
    <View style={lg.point}>
      <Feather name={icon} size={15} color={couleurs.accent} />
      <Text style={lg.pointText}>{label}</Text>
    </View>
  );
}

function Feature({ number, label }: { number: string; label: string }) {
  return (
    <View style={styles.feature}>
      <Text style={styles.featureNumber}>{number}</Text>
      <Text style={styles.featureLabel}>{label}</Text>
    </View>
  );
}

function Notice({ message, tone }: { message: string; tone: 'error' | 'success' }) {
  return (
    <View style={[styles.notice, tone === 'error' ? styles.noticeError : styles.noticeSuccess]}>
      <Text style={tone === 'error' ? styles.noticeErrorText : styles.noticeSuccessText}>
        {message}
      </Text>
    </View>
  );
}

type FieldProps = {
  keyboardType?: 'default' | 'phone-pad';
  label: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  value: string;
};

function Field({ keyboardType = 'default', label, onChangeText, placeholder, value }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        autoCapitalize={keyboardType === 'default' ? 'words' : 'none'}
        keyboardType={keyboardType}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={couleurs.attenue}
        style={styles.input}
        value={value}
      />
    </View>
  );
}

const lg = StyleSheet.create({
  screen: { flex: 1, backgroundColor: couleurs.fond },
  scroll: { flexGrow: 1, justifyContent: 'space-between', padding: 24, paddingTop: 52, gap: 24 },
  hero: { flex: 1, gap: 28 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logoMark: { width: 44, height: 44, borderRadius: 13, backgroundColor: couleurs.accent, alignItems: 'center', justifyContent: 'center' },
  logoMarkText: { color: couleurs.accentTexte, fontSize: 20, fontWeight: '900' },
  logo: { color: couleurs.encre, fontSize: 24, fontWeight: '900', letterSpacing: 1 },
  heroCenter: { gap: 14, marginTop: 20 },
  eyebrow: { color: couleurs.accent, fontSize: 11, fontWeight: '900', letterSpacing: 1.4 },
  title: { color: couleurs.encre, fontSize: 40, fontWeight: '900', letterSpacing: -1.2, lineHeight: 43 },
  sub: { color: couleurs.texte, fontSize: 15, lineHeight: 23 },
  points: { gap: 12, marginTop: 4 },
  point: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pointText: { color: couleurs.texte, fontSize: 14, fontWeight: '600' },
  actions: { gap: 12 },
  primary: { alignItems: 'center', justifyContent: 'center', backgroundColor: couleurs.accent, borderRadius: 14, minHeight: 54 },
  primaryText: { color: couleurs.accentTexte, fontSize: 16, fontWeight: '900' },
  secondary: { alignItems: 'center', justifyContent: 'center', borderColor: couleurs.bordureForte, borderWidth: 1, borderRadius: 14, minHeight: 54 },
  secondaryText: { color: couleurs.encre, fontSize: 16, fontWeight: '800' },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.5 },
  secure: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center', marginTop: 4 },
  secureText: { color: couleurs.attenue, fontSize: 12, textAlign: 'center', flexShrink: 1 },
});

const styles = StyleSheet.create({
  page: { backgroundColor: couleurs.fond, flexGrow: 1, justifyContent: 'center', minHeight: '100%', padding: 20 },
  shell: { alignSelf: 'center', backgroundColor: couleurs.carte, borderColor: couleurs.bordure, borderWidth: 1, borderRadius: 28, maxWidth: 1180, overflow: 'hidden', width: '100%' },
  shellWide: { flexDirection: 'row', minHeight: 640 },
  hero: { justifyContent: 'space-between', minHeight: 360, padding: 32, backgroundColor: couleurs.inputFond },
  heroWide: { flex: 1.08, padding: 56 },
  brandRow: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  brandMark: { alignItems: 'center', backgroundColor: couleurs.accent, borderRadius: 12, height: 42, justifyContent: 'center', width: 42 },
  brandMarkText: { color: couleurs.accentTexte, fontSize: 21, fontWeight: '900' },
  brand: { color: couleurs.encre, fontSize: 25, fontWeight: '900', letterSpacing: 0.5 },
  heroCopy: { marginVertical: 40, maxWidth: 520 },
  eyebrow: { color: couleurs.accent, fontSize: 12, fontWeight: '900', letterSpacing: 2.2, marginBottom: 16 },
  heroTitle: { color: couleurs.encre, fontSize: 42, fontWeight: '900', letterSpacing: -1.4, lineHeight: 46, maxWidth: 470 },
  heroText: { color: couleurs.texte, fontSize: 16, lineHeight: 25, marginTop: 20, maxWidth: 480 },
  featureRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 26 },
  feature: { borderTopColor: couleurs.bordure, borderTopWidth: 1, maxWidth: 210, paddingTop: 14 },
  featureNumber: { color: couleurs.accent, fontSize: 11, fontWeight: '900', marginBottom: 6 },
  featureLabel: { color: couleurs.texte, fontSize: 13, lineHeight: 18 },
  panel: { backgroundColor: couleurs.carte, justifyContent: 'center', minHeight: 420 },
  panelWide: { flex: 0.92 },
  panelContent: { alignSelf: 'center', maxWidth: 470, padding: 30, width: '100%' },
  panelEyebrow: { color: couleurs.accent, fontSize: 11, fontWeight: '900', letterSpacing: 1.6, marginBottom: 10 },
  panelTitle: { color: couleurs.encre, fontSize: 30, fontWeight: '900', letterSpacing: -0.6, lineHeight: 34 },
  panelText: { color: couleurs.texte, fontSize: 15, lineHeight: 23, marginBottom: 26, marginTop: 12 },
  primaryButton: { alignItems: 'center', backgroundColor: couleurs.accent, borderRadius: 14, justifyContent: 'center', marginTop: 14, minHeight: 54, paddingHorizontal: 22 },
  primaryButtonText: { color: couleurs.accentTexte, fontSize: 16, fontWeight: '800' },
  secondaryButton: { alignItems: 'center', borderColor: couleurs.bordureForte, borderRadius: 14, borderWidth: 1, justifyContent: 'center', marginTop: 12, minHeight: 54, paddingHorizontal: 22 },
  secondaryButtonText: { color: couleurs.encre, fontSize: 16, fontWeight: '800' },
  buttonPressed: { opacity: 0.8, transform: [{ scale: 0.99 }] },
  buttonDisabled: { opacity: 0.5 },
  securityNote: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 24 },
  securityIcon: { color: couleurs.vert, fontSize: 16, fontWeight: '900' },
  securityText: { color: couleurs.attenue, flex: 1, fontSize: 12, lineHeight: 17 },
  profileHeader: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 22 },
  profileName: { color: couleurs.encre, fontSize: 24, fontWeight: '900', letterSpacing: -0.4 },
  profileEmail: { color: couleurs.attenue, fontSize: 13, marginTop: 4 },
  logoutText: { color: couleurs.accent, fontSize: 13, fontWeight: '800', marginTop: 3 },
  inlineLoading: { alignItems: 'center', flexDirection: 'row', gap: 10, marginBottom: 16 },
  muted: { color: couleurs.attenue, fontSize: 14 },
  formGrid: { gap: 15 },
  field: { gap: 7 },
  fieldLabel: { color: couleurs.labelInk, fontSize: 12, fontWeight: '800' },
  input: { backgroundColor: couleurs.inputFond, borderColor: couleurs.bordure, borderRadius: 12, borderWidth: 1, color: couleurs.encre, fontSize: 15, minHeight: 49, paddingHorizontal: 15 },
  notice: { borderRadius: 11, marginTop: 16, padding: 13 },
  noticeError: { backgroundColor: couleurs.dangerFond },
  noticeSuccess: { backgroundColor: couleurs.successFond },
  noticeErrorText: { color: couleurs.erreurTexte, fontSize: 13, lineHeight: 18 },
  noticeSuccessText: { color: couleurs.vert, fontSize: 13, lineHeight: 18 },
  dataNote: { color: couleurs.attenue, fontSize: 11, lineHeight: 17, marginTop: 18, textAlign: 'center' },
  loadingPage: { alignItems: 'center', backgroundColor: couleurs.fond, flex: 1, gap: 16, justifyContent: 'center' },
});
