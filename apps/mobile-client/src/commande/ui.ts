import { StyleSheet } from 'react-native';

import type { StatutCommande } from '../api/commande';
import { activePalette } from '../theme/palettes';

/** Palette O'kit active (clair crème/orange ou sombre maquette, selon le thème système). */
export const couleurs = activePalette;

export function formatPrix(montant: number) {
  return `${Number(montant).toFixed(2).replace('.', ',')} €`;
}

export function prixTtc(prixHt: number, tauxTva: number) {
  return Math.round(prixHt * (1 + tauxTva / 100) * 100) / 100;
}

export function formatDate(iso: string | null) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

export const libelleStatut: Record<StatutCommande, string> = {
  PANIER: 'Panier',
  EN_ATTENTE_PAIEMENT: 'En attente de paiement',
  CONFIRMEE: 'Confirmée',
  EN_PREPARATION: 'En préparation',
  EXPEDIEE: 'Expédiée',
  LIVREE: 'Livrée',
  ANNULEE: 'Annulée',
};

export function styleStatut(statut: StatutCommande) {
  if (statut === 'ANNULEE') return { backgroundColor: couleurs.dangerFond, color: couleurs.danger };
  if (statut === 'LIVREE' || statut === 'EXPEDIEE') return { backgroundColor: couleurs.vertFond, color: couleurs.badgeVertTexte };
  return { backgroundColor: couleurs.badgeFond, color: couleurs.badgeTexte };
}

/** Couleur du numéro de commande dans la liste : bleu en cours, vert livrée, rouge annulée. */
export function couleurStatut(statut: StatutCommande) {
  if (statut === 'LIVREE') return couleurs.vert;
  if (statut === 'ANNULEE') return couleurs.danger;
  return couleurs.bleu;
}

export function estAnnulable(statut: StatutCommande) {
  return statut === 'EN_ATTENTE_PAIEMENT' || statut === 'CONFIRMEE' || statut === 'EN_PREPARATION';
}

/** Styles partagés par les écrans panier / commande (même DA que addresses.tsx). */
export const ui = StyleSheet.create({
  loadingPage: { alignItems: 'center', backgroundColor: couleurs.fond, flex: 1, justifyContent: 'center' },
  page: { backgroundColor: couleurs.fond, flexGrow: 1, padding: 20 },
  container: { alignSelf: 'center', maxWidth: 1080, width: '100%' },
  header: { alignItems: 'flex-start', flexDirection: 'row', flexWrap: 'wrap', gap: 20, justifyContent: 'space-between', marginBottom: 26 },
  headerCopy: { maxWidth: 680 },
  eyebrow: { color: couleurs.eyebrow, fontSize: 11, fontWeight: '900', letterSpacing: 1.8, marginBottom: 8 },
  title: { color: couleurs.encre, fontSize: 40, fontWeight: '800', letterSpacing: -1.4 },
  subtitle: { color: couleurs.texte, fontSize: 15, lineHeight: 23, marginTop: 10 },
  headerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  backButton: { borderColor: couleurs.bordureForte, borderRadius: 12, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 12 },
  backButtonText: { color: couleurs.encre, fontSize: 13, fontWeight: '800' },
  accentButton: { backgroundColor: couleurs.accent, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 },
  accentButtonText: { color: couleurs.accentTexte, fontSize: 13, fontWeight: '800' },
  pressed: { opacity: 0.8, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.5 },
  loadingBlock: { alignItems: 'center', flexDirection: 'row', gap: 10, paddingVertical: 24 },
  muted: { color: couleurs.attenue, fontSize: 14 },
  emptyCard: { backgroundColor: couleurs.carte, borderColor: couleurs.bordure, borderRadius: 18, borderStyle: 'dashed', borderWidth: 1, padding: 28, gap: 14 },
  emptyTitle: { color: couleurs.encre, fontSize: 20, fontWeight: '800' },
  emptyText: { color: couleurs.faible, fontSize: 14, lineHeight: 21 },
  card: { backgroundColor: couleurs.carte, borderColor: couleurs.bordure, borderRadius: 18, borderWidth: 1, padding: 22 },
  cardTitle: { color: couleurs.encre, fontSize: 20, fontWeight: '800' },
  cardMeta: { color: couleurs.texte, fontSize: 14, lineHeight: 20 },
  sectionTitle: { color: couleurs.encre, fontSize: 18, fontWeight: '800', marginBottom: 12 },
  badge: { borderRadius: 999, fontSize: 10, fontWeight: '900', letterSpacing: 1, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 6 },
  flocageBadge: { alignSelf: 'flex-start', backgroundColor: couleurs.encre, borderRadius: 8, marginTop: 8, paddingHorizontal: 10, paddingVertical: 6 },
  flocageBadgeText: { color: couleurs.accentTexte, fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  row: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  divider: { borderTopColor: couleurs.divider, borderTopWidth: 1, marginVertical: 14 },
  totalLabel: { color: couleurs.texte, fontSize: 14 },
  totalValue: { color: couleurs.encre, fontSize: 14, fontWeight: '700' },
  grandTotalLabel: { color: couleurs.encre, fontSize: 18, fontWeight: '800' },
  grandTotalValue: { color: couleurs.encre, fontSize: 22, fontWeight: '800' },
  primaryAction: { alignItems: 'center', backgroundColor: couleurs.accent, borderRadius: 13, justifyContent: 'center', minHeight: 50, paddingHorizontal: 20 },
  primaryActionText: { color: couleurs.accentTexte, fontSize: 15, fontWeight: '800' },
  secondaryAction: { alignItems: 'center', borderColor: couleurs.bordureForte, borderRadius: 12, borderWidth: 1, justifyContent: 'center', minHeight: 48, paddingHorizontal: 20 },
  secondaryActionText: { color: couleurs.encre, fontSize: 14, fontWeight: '800' },
  actionText: { color: couleurs.vert, fontSize: 13, fontWeight: '800' },
  dangerText: { color: couleurs.danger, fontSize: 13, fontWeight: '800' },
  confirmBox: { backgroundColor: couleurs.confirmFond, borderRadius: 12, marginTop: 14, padding: 14 },
  confirmText: { color: couleurs.confirmTexte, fontSize: 13, fontWeight: '700' },
  inlineActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  secondarySmall: { borderColor: couleurs.bordureForte, borderRadius: 9, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 9 },
  secondarySmallText: { color: couleurs.texte, fontSize: 12, fontWeight: '800' },
  dangerSmall: { backgroundColor: couleurs.danger, borderRadius: 9, paddingHorizontal: 13, paddingVertical: 9 },
  dangerSmallText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  notice: { borderRadius: 12, marginBottom: 18, padding: 14 },
  noticeError: { backgroundColor: couleurs.dangerFond },
  noticeSuccess: { backgroundColor: couleurs.successFond },
  noticeErrorText: { color: couleurs.erreurTexte, fontSize: 13, lineHeight: 19 },
  noticeSuccessText: { color: couleurs.vert, fontSize: 13, lineHeight: 19 },
  fieldLabel: { color: couleurs.labelInk, fontSize: 12, fontWeight: '800' },
  input: { backgroundColor: couleurs.inputFond, borderColor: couleurs.bordure, borderRadius: 12, borderWidth: 1, color: couleurs.encre, fontSize: 15, minHeight: 49, paddingHorizontal: 15 },
  stepper: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  stepperButton: { alignItems: 'center', borderColor: couleurs.bordureForte, borderRadius: 10, borderWidth: 1, height: 36, justifyContent: 'center', width: 36 },
  stepperButtonText: { color: couleurs.encre, fontSize: 18, fontWeight: '800' },
  stepperValue: { color: couleurs.encre, fontSize: 16, fontWeight: '800', minWidth: 30, textAlign: 'center' },
});
