import { Feather } from '@expo/vector-icons';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { CommandeApiError, Commande, getPanier, validerCommande } from '../api/commande';
import { createUserAddress, listUserAddresses, UserAddress } from '../api/userAddresses';
import { useAuth } from '../auth/AuthProvider';
import { Totaux } from '../commande/LigneArticle';
import { couleurs, formatPrix, ui } from '../commande/ui';

/** ms-commande exige un code postal français à 5 chiffres. */
function estLivrable(adresse: UserAddress) {
  return /^\d{5}$/.test(adresse.postalCode ?? '');
}

type Phase = 'livraison' | 'recap';
const ETAPES: { cle: Phase | 'paiement'; label: string }[] = [
  { cle: 'livraison', label: 'Livraison' },
  { cle: 'recap', label: 'Récap' },
  { cle: 'paiement', label: 'Paiement' },
];

const FORM_VIDE = { prenom: '', nom: '', telephone: '', rue: '', complement: '', codePostal: '', ville: '' };

export default function ValidationScreen() {
  const router = useRouter();
  const { accessToken, authenticatedFetch, isReady } = useAuth();
  const [panier, setPanier] = useState<Commande | null>(null);
  const [adresses, setAdresses] = useState<UserAddress[]>([]);
  const [idAdresse, setIdAdresse] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('livraison');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(FORM_VIDE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isReady || !accessToken) return;
    let active = true;
    Promise.all([getPanier(authenticatedFetch), listUserAddresses(authenticatedFetch)])
      .then(([loadedPanier, loadedAdresses]) => {
        if (!active) return;
        setPanier(loadedPanier);
        setAdresses(loadedAdresses);
        const parDefaut = loadedAdresses.find((a) => a.defaultAddress && estLivrable(a)) ?? loadedAdresses.find(estLivrable);
        setIdAdresse(parDefaut?.id ?? null);
        setShowForm(loadedAdresses.length === 0);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'La validation est indisponible.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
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

  const adresse = adresses.find((a) => a.id === idAdresse) ?? null;
  const panierVide = !panier || panier.lignes.length === 0;
  const champ = (cle: keyof typeof FORM_VIDE) => (valeur: string) => setForm((f) => ({ ...f, [cle]: valeur }));

  // Étape 1 → 2 : adresse choisie (existante) ou saisie en ligne (créée sans quitter le flux).
  async function versRecap() {
    setError(null);
    if (showForm) {
      const prenom = form.prenom.trim();
      const nom = form.nom.trim();
      const rue = form.rue.trim();
      const ville = form.ville.trim();
      const codePostal = form.codePostal.trim();
      if (!prenom || !nom || !rue || !ville) {
        setError('Renseigne le prénom, le nom, l’adresse et la ville.');
        return;
      }
      if (!/^\d{5}$/.test(codePostal)) {
        setError('Le code postal doit comporter 5 chiffres (livraison en France).');
        return;
      }
      setSaving(true);
      try {
        const creee = await createUserAddress(authenticatedFetch, {
          label: 'Livraison',
          recipientFirstName: prenom,
          recipientLastName: nom,
          phoneNumber: form.telephone.trim(),
          addressLine1: rue,
          addressLine2: form.complement.trim() || null,
          city: ville,
          region: null,
          postalCode: codePostal,
          countryCode: 'FR',
        });
        setAdresses((current) => [creee, ...current]);
        setIdAdresse(creee.id);
        setShowForm(false);
        setForm(FORM_VIDE);
        setPhase('recap');
      } catch (saveError) {
        setError(saveError instanceof Error ? saveError.message : "L'adresse n'a pas pu être enregistrée.");
      } finally {
        setSaving(false);
      }
      return;
    }
    if (!adresse || !estLivrable(adresse)) {
      setError('Choisis une adresse de livraison en France.');
      return;
    }
    setPhase('recap');
  }

  // Étape 2 → 3 : création de la commande puis passage au paiement Stripe.
  async function confirmer() {
    if (!adresse) {
      setError('Adresse de livraison manquante.');
      setPhase('livraison');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const commande = await validerCommande(authenticatedFetch, {
        rue: adresse.addressLine1,
        complement: adresse.addressLine2,
        codePostal: adresse.postalCode ?? '',
        ville: adresse.city,
      });
      router.replace(`/paiement/${commande.idCommande}`);
    } catch (orderError) {
      if (orderError instanceof CommandeApiError && orderError.manques.length > 0) {
        setError(`${orderError.message}. Ajuste les quantités dans ton panier.`);
      } else {
        setError(orderError instanceof Error ? orderError.message : "La commande n'a pas pu être validée.");
      }
      if (orderError instanceof CommandeApiError && orderError.status === 409) {
        getPanier(authenticatedFetch).then(setPanier).catch(() => undefined);
      }
    } finally {
      setBusy(false);
    }
  }

  const etapeActive = phase === 'livraison' ? 0 : 1;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retour"
          onPress={() => (phase === 'recap' ? setPhase('livraison') : router.back())}
          style={styles.backBtn}
        >
          <Feather name="chevron-left" size={22} color={couleurs.encre} />
        </Pressable>
        <Text style={styles.headerTitle}>COMMANDE</Text>
        <View style={styles.backBtn} />
      </View>

      <View style={styles.steps}>
        {ETAPES.map((etape, index) => {
          const done = index < etapeActive;
          const current = index === etapeActive;
          return (
            <View key={etape.cle} style={styles.step}>
              {index > 0 ? <View style={[styles.stepLine, (done || current) && styles.stepLineOn]} /> : null}
              <View style={[styles.stepDot, (done || current) && styles.stepDotOn]}>
                {done ? <Feather name="check" size={13} color={couleurs.accentTexte} /> : <Text style={[styles.stepNum, current && styles.stepNumOn]}>{index + 1}</Text>}
              </View>
              <Text style={[styles.stepLabel, (done || current) && styles.stepLabelOn]}>{etape.label}</Text>
            </View>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {error ? (
          <View style={[ui.notice, ui.noticeError]}>
            <Text style={ui.noticeErrorText}>{error}</Text>
          </View>
        ) : null}

        {loading ? (
          <View style={ui.loadingBlock}>
            <ActivityIndicator color={couleurs.accent} />
            <Text style={ui.muted}>Préparation de ta commande…</Text>
          </View>
        ) : null}

        {!loading && panierVide ? (
          <View style={ui.emptyCard}>
            <Text style={ui.emptyTitle}>Ton panier est vide.</Text>
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/catalogue')} style={[ui.primaryAction, styles.alignStart]}>
              <Text style={ui.primaryActionText}>Voir le catalogue</Text>
            </Pressable>
          </View>
        ) : null}

        {/* ÉTAPE 1 — LIVRAISON */}
        {!loading && !panierVide && phase === 'livraison' ? (
          <>
            <Text style={styles.sectionTitle}>ADRESSE DE LIVRAISON</Text>

            {adresses.length > 0 && !showForm ? (
              <View style={{ gap: 12 }}>
                {adresses.map((a) => {
                  const livrable = estLivrable(a);
                  const choisie = a.id === idAdresse;
                  return (
                    <Pressable
                      key={a.id}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: choisie, disabled: !livrable }}
                      disabled={!livrable}
                      onPress={() => setIdAdresse(a.id)}
                      style={[styles.addrCard, choisie && styles.addrCardOn, !livrable && ui.disabled]}
                    >
                      <View style={ui.row}>
                        <Text style={styles.addrName}>{a.recipientFirstName} {a.recipientLastName}</Text>
                        {choisie ? <Feather name="check-circle" size={18} color={couleurs.accent} /> : null}
                      </View>
                      <Text style={styles.addrLine}>{a.addressLine1}{a.addressLine2 ? `, ${a.addressLine2}` : ''}</Text>
                      <Text style={styles.addrLine}>{[a.postalCode, a.city].filter(Boolean).join(' ')}</Text>
                      {!livrable ? <Text style={styles.addrWarn}>Livraison en France uniquement (code postal à 5 chiffres)</Text> : null}
                    </Pressable>
                  );
                })}
                <Pressable accessibilityRole="button" onPress={() => setShowForm(true)} style={styles.addNew}>
                  <Feather name="plus" size={16} color={couleurs.accent} />
                  <Text style={styles.addNewText}>Saisir une nouvelle adresse</Text>
                </Pressable>
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                <View style={styles.formRow}>
                  <Field label="PRÉNOM" value={form.prenom} onChange={champ('prenom')} placeholder="Jean" style={styles.half} />
                  <Field label="NOM" value={form.nom} onChange={champ('nom')} placeholder="Dupont" style={styles.half} />
                </View>
                <Field label="TÉLÉPHONE" value={form.telephone} onChange={champ('telephone')} placeholder="06 12 34 56 78" keyboard="phone-pad" />
                <Field label="ADRESSE" value={form.rue} onChange={champ('rue')} placeholder="Numéro et rue" />
                <Field label="COMPLÉMENT" value={form.complement} onChange={champ('complement')} placeholder="Apt, bâtiment… (optionnel)" />
                <View style={styles.formRow}>
                  <Field label="CODE POSTAL" value={form.codePostal} onChange={(v) => champ('codePostal')(v.replace(/\D/g, '').slice(0, 5))} placeholder="75001" keyboard="number-pad" style={styles.half} />
                  <Field label="VILLE" value={form.ville} onChange={champ('ville')} placeholder="Paris" style={styles.half} />
                </View>
                {adresses.length > 0 ? (
                  <Pressable accessibilityRole="button" onPress={() => setShowForm(false)} style={styles.linkBtn}>
                    <Text style={styles.linkBtnText}>← Utiliser une adresse enregistrée</Text>
                  </Pressable>
                ) : null}
              </View>
            )}
          </>
        ) : null}

        {/* ÉTAPE 2 — RÉCAP */}
        {!loading && !panierVide && panier && phase === 'recap' ? (
          <>
            <Text style={styles.sectionTitle}>RÉCAPITULATIF</Text>
            <View style={styles.recapCard}>
              <Text style={styles.recapHead}>{panier.lignes.length} ARTICLE(S)</Text>
              {panier.lignes.map((ligne) => (
                <View key={ligne.idLigneCommande} style={styles.recapLine}>
                  <Text style={styles.recapItem} numberOfLines={2}>
                    {ligne.quantite} × {ligne.titreProduit} ({ligne.taille}){ligne.flocage ? ` · ${ligne.flocage.texte} ${ligne.flocage.numero}` : ''}
                  </Text>
                  <Text style={styles.recapPrice}>{formatPrix(ligne.totalTtc)}</Text>
                </View>
              ))}
            </View>

            <Totaux commande={panier} />

            {adresse ? (
              <View style={styles.recapCard}>
                <Text style={styles.recapHead}>LIVRAISON À</Text>
                <Text style={styles.addrName}>{adresse.recipientFirstName} {adresse.recipientLastName}</Text>
                <Text style={styles.addrLine}>{adresse.addressLine1}{adresse.addressLine2 ? `, ${adresse.addressLine2}` : ''}</Text>
                <Text style={styles.addrLine}>{[adresse.postalCode, adresse.city].filter(Boolean).join(' ')}, France</Text>
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      {!loading && !panierVide && panier ? (
        <View style={styles.footer}>
          {phase === 'livraison' ? (
            <Pressable accessibilityRole="button" disabled={saving} onPress={() => void versRecap()} style={({ pressed }) => [ui.primaryAction, pressed && ui.pressed, saving && ui.disabled]}>
              {saving ? <ActivityIndicator color={couleurs.accentTexte} /> : <Text style={ui.primaryActionText}>Continuer vers le récapitulatif →</Text>}
            </Pressable>
          ) : (
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => void confirmer()} style={({ pressed }) => [ui.primaryAction, pressed && ui.pressed, busy && ui.disabled]}>
              {busy ? <ActivityIndicator color={couleurs.accentTexte} /> : <Text style={ui.primaryActionText}>Confirmer · payer {formatPrix(panier.totalTtc)}</Text>}
            </Pressable>
          )}
        </View>
      ) : null}
    </View>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  keyboard,
  style,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  keyboard?: 'default' | 'phone-pad' | 'number-pad';
  style?: object;
}) {
  return (
    <View style={[styles.field, style]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={couleurs.attenue}
        keyboardType={keyboard ?? 'default'}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: couleurs.fond },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: couleurs.fond },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  backBtn: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: couleurs.encre, fontSize: 16, fontWeight: '900', letterSpacing: 1 },
  steps: { flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 14 },
  step: { flex: 1, alignItems: 'center', gap: 6 },
  stepLine: { position: 'absolute', top: 13, right: '50%', width: '100%', height: 2, backgroundColor: couleurs.bordure },
  stepLineOn: { backgroundColor: couleurs.accent },
  stepDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: couleurs.inputFond, borderWidth: 2, borderColor: couleurs.bordure, alignItems: 'center', justifyContent: 'center' },
  stepDotOn: { backgroundColor: couleurs.accent, borderColor: couleurs.accent },
  stepNum: { color: couleurs.attenue, fontSize: 12, fontWeight: '900' },
  stepNumOn: { color: couleurs.accentTexte },
  stepLabel: { color: couleurs.attenue, fontSize: 12, fontWeight: '700' },
  stepLabelOn: { color: couleurs.encre, fontWeight: '800' },
  content: { padding: 16, gap: 14, paddingBottom: 24 },
  sectionTitle: { color: couleurs.encre, fontSize: 20, fontWeight: '900', letterSpacing: 0.5 },
  alignStart: { alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 20 },
  addrCard: { backgroundColor: couleurs.carte, borderRadius: 14, borderWidth: 1, borderColor: couleurs.bordure, padding: 14, gap: 4 },
  addrCardOn: { borderColor: couleurs.accent, borderWidth: 2 },
  addrName: { color: couleurs.encre, fontSize: 15, fontWeight: '800' },
  addrLine: { color: couleurs.texte, fontSize: 14 },
  addrWarn: { color: couleurs.danger, fontSize: 12, fontWeight: '700', marginTop: 4 },
  addNew: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: couleurs.bordureForte, borderStyle: 'dashed', borderRadius: 12, paddingVertical: 14 },
  addNewText: { color: couleurs.accent, fontSize: 14, fontWeight: '800' },
  formRow: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
  field: { gap: 7 },
  fieldLabel: { color: couleurs.attenue, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  input: { backgroundColor: couleurs.inputFond, borderColor: couleurs.bordure, borderRadius: 12, borderWidth: 1, color: couleurs.encre, fontSize: 15, minHeight: 50, paddingHorizontal: 14 },
  linkBtn: { alignSelf: 'flex-start', paddingVertical: 6 },
  linkBtnText: { color: couleurs.accent, fontSize: 13, fontWeight: '800' },
  recapCard: { backgroundColor: couleurs.carte, borderRadius: 14, borderWidth: 1, borderColor: couleurs.bordure, padding: 14, gap: 8 },
  recapHead: { color: couleurs.attenue, fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  recapLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  recapItem: { color: couleurs.texte, fontSize: 14, flex: 1 },
  recapPrice: { color: couleurs.vert, fontSize: 14, fontWeight: '800' },
  footer: { backgroundColor: couleurs.carte, borderTopColor: couleurs.bordure, borderTopWidth: 1, padding: 16 },
});
