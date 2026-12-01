import { Feather } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CatalogueFilters } from '../api/catalogue';
import { couleurs } from '../commande/ui';
import { CatalogueFilterState, EMPTY_FILTERS } from './catalogueTypes';

type Props = {
  visible: boolean;
  value: CatalogueFilterState;
  references: CatalogueFilters;
  onChange: (value: CatalogueFilterState) => void;
  onApply: () => void;
  onClose: () => void;
};

export function CatalogueFilterModal({ visible, value, references, onChange, onApply, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const clubs = useMemo(() => references.equipes.filter((team) => team.type === 'CLUB').map((team) => team.nom), [references.equipes]);
  const selections = useMemo(() => references.equipes.filter((team) => team.type === 'SELECTION').map((team) => team.nom), [references.equipes]);

  const setType = (type: CatalogueFilterState['category']) => {
    onChange({
      ...value,
      category: type,
      teamName: type === 'ALL' || type === value.teamType ? value.teamName : null,
      teamType: type === 'CLUB' || type === 'SELECTION' ? type : null,
    });
  };

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable accessibilityLabel="Fermer les filtres" style={StyleSheet.absoluteFill} onPress={onClose} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.keyboardArea}>
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.handle} />
            <View style={styles.header}>
              <View>
                <Text style={styles.title}>Filtres</Text>
                <Text style={styles.subtitle}>Affiner les maillots affichés</Text>
              </View>
              <Pressable accessibilityLabel="Fermer" onPress={onClose} style={styles.closeButton}>
                <Feather name="x" size={20} color={couleurs.encre} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Type de maillot</Text>
              <View style={styles.segmented}>
                {([
                  ['ALL', 'Tous'],
                  ['CLUB', 'Clubs'],
                  ['SELECTION', 'Sélections'],
                ] as const).map(([type, label]) => (
                  <Pressable key={type} onPress={() => setType(type)} style={[styles.segment, value.category === type && styles.segmentActive]}>
                    <Text style={[styles.segmentText, value.category === type && styles.segmentTextActive]}>{label}</Text>
                  </Pressable>
                ))}
              </View>

              {value.category !== 'SELECTION' ? (
                <SelectField
                  label="Club"
                  options={clubs}
                  placeholder="Tous les clubs"
                  selected={value.teamType === 'CLUB' ? value.teamName : null}
                  onSelect={(teamName) => onChange({ ...value, teamName, teamType: teamName ? 'CLUB' : null })}
                />
              ) : null}

              {value.category !== 'CLUB' ? (
                <SelectField
                  label="Sélection nationale"
                  options={selections}
                  placeholder="Toutes les sélections"
                  selected={value.teamType === 'SELECTION' ? value.teamName : null}
                  onSelect={(teamName) => onChange({ ...value, teamName, teamType: teamName ? 'SELECTION' : null })}
                />
              ) : null}

              <SelectField
                label="Marque"
                options={references.marques.map((brand) => brand.nomMarque)}
                placeholder="Toutes les marques"
                selected={value.brand}
                onSelect={(brand) => onChange({ ...value, brand })}
              />
              <SelectField
                label="Saison"
                options={references.saisons.map((season) => season.nom)}
                placeholder="Toutes les saisons"
                selected={value.season}
                onSelect={(season) => onChange({ ...value, season })}
              />

              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Prix</Text>
                <View style={styles.priceRow}>
                  <PriceField label="Minimum" value={value.minPrice} onChange={(minPrice) => onChange({ ...value, minPrice })} />
                  <PriceField label="Maximum" value={value.maxPrice} onChange={(maxPrice) => onChange({ ...value, maxPrice })} />
                </View>
              </View>

              <View style={styles.stockRow}>
                <View style={styles.stockCopy}>
                  <Text style={styles.label}>Disponibilité</Text>
                  <Text style={styles.help}>Afficher uniquement les produits en stock</Text>
                </View>
                <Switch
                  accessibilityLabel="En stock uniquement"
                  onValueChange={(inStockOnly) => onChange({ ...value, inStockOnly })}
                  trackColor={{ false: couleurs.bordureForte, true: couleurs.accent }}
                  thumbColor={couleurs.carte}
                  value={value.inStockOnly}
                />
              </View>
            </ScrollView>

            <View style={styles.actions}>
              <Pressable onPress={() => onChange({ ...EMPTY_FILTERS })} style={styles.resetButton}>
                <Text style={styles.resetText}>Réinitialiser</Text>
              </Pressable>
              <Pressable onPress={onApply} style={styles.applyButton}>
                <Text style={styles.applyText}>Voir les résultats</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function SelectField({ label, options, placeholder, selected, onSelect }: { label: string; options: string[]; placeholder: string; selected: string | null; onSelect: (value: string | null) => void }) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const visibleOptions = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('fr');
    return normalized ? options.filter((option) => option.toLocaleLowerCase('fr').includes(normalized)) : options;
  }, [options, query]);

  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded((current) => !current)} style={styles.selectButton}>
        <Text numberOfLines={1} style={[styles.selectText, !selected && styles.placeholder]}>{selected ?? placeholder}</Text>
        <Feather name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={couleurs.attenue} />
      </Pressable>
      {expanded ? (
        <View style={styles.optionsPanel}>
          {options.length > 6 ? (
            <View style={styles.optionSearch}>
              <Feather name="search" size={16} color={couleurs.attenue} />
              <TextInput onChangeText={setQuery} placeholder={`Rechercher ${label.toLocaleLowerCase('fr')}`} placeholderTextColor={couleurs.attenue} style={styles.optionSearchInput} value={query} />
            </View>
          ) : null}
          <Pressable onPress={() => { onSelect(null); setExpanded(false); setQuery(''); }} style={styles.option}>
            <Text style={[styles.optionText, selected === null && styles.optionTextActive]}>{placeholder}</Text>
            {selected === null ? <Feather name="check" size={16} color={couleurs.accent} /> : null}
          </Pressable>
          {visibleOptions.map((option) => (
            <Pressable key={option} onPress={() => { onSelect(option); setExpanded(false); setQuery(''); }} style={styles.option}>
              <Text style={[styles.optionText, selected === option && styles.optionTextActive]}>{option}</Text>
              {selected === option ? <Feather name="check" size={16} color={couleurs.accent} /> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function PriceField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <View style={styles.priceField}>
      <Text style={styles.priceLabel}>{label}</Text>
      <View style={styles.priceInputRow}>
        <TextInput keyboardType="decimal-pad" onChangeText={(text) => onChange(text.replace(/[^0-9,.]/g, ''))} placeholder="0" placeholderTextColor={couleurs.attenue} style={styles.priceInput} value={value} />
        <Text style={styles.currency}>€</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(1, 14, 27, 0.58)', justifyContent: 'flex-end' },
  keyboardArea: { maxHeight: '92%', justifyContent: 'flex-end' },
  sheet: { backgroundColor: couleurs.carte, borderTopLeftRadius: 26, borderTopRightRadius: 26, maxHeight: '92%', overflow: 'hidden' },
  handle: { alignSelf: 'center', backgroundColor: couleurs.bordureForte, borderRadius: 3, height: 5, marginTop: 10, width: 44 },
  header: { alignItems: 'center', borderBottomColor: couleurs.bordure, borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', padding: 18 },
  title: { color: couleurs.encre, fontSize: 23, fontWeight: '900' },
  subtitle: { color: couleurs.attenue, fontSize: 13, marginTop: 2 },
  closeButton: { alignItems: 'center', backgroundColor: couleurs.inputFond, borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  content: { gap: 18, padding: 18, paddingBottom: 24 },
  label: { color: couleurs.encre, fontSize: 13, fontWeight: '800' },
  segmented: { backgroundColor: couleurs.inputFond, borderRadius: 14, flexDirection: 'row', padding: 4 },
  segment: { alignItems: 'center', borderRadius: 11, flex: 1, paddingHorizontal: 8, paddingVertical: 10 },
  segmentActive: { backgroundColor: couleurs.accent },
  segmentText: { color: couleurs.texte, fontSize: 12, fontWeight: '800' },
  segmentTextActive: { color: couleurs.accentTexte },
  fieldGroup: { gap: 7 },
  selectButton: { alignItems: 'center', backgroundColor: couleurs.inputFond, borderColor: couleurs.bordure, borderRadius: 12, borderWidth: 1, flexDirection: 'row', minHeight: 48, paddingHorizontal: 14 },
  selectText: { color: couleurs.encre, flex: 1, fontSize: 14, fontWeight: '700' },
  placeholder: { color: couleurs.attenue, fontWeight: '500' },
  optionsPanel: { backgroundColor: couleurs.carte, borderColor: couleurs.bordure, borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  optionSearch: { alignItems: 'center', backgroundColor: couleurs.inputFond, flexDirection: 'row', gap: 8, margin: 8, paddingHorizontal: 10 },
  optionSearchInput: { color: couleurs.encre, flex: 1, minHeight: 40 },
  option: { alignItems: 'center', borderTopColor: couleurs.bordure, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', minHeight: 43, paddingHorizontal: 12 },
  optionText: { color: couleurs.texte, flex: 1, fontSize: 13 },
  optionTextActive: { color: couleurs.accent, fontWeight: '800' },
  priceRow: { flexDirection: 'row', gap: 10 },
  priceField: { flex: 1, gap: 5 },
  priceLabel: { color: couleurs.attenue, fontSize: 11, fontWeight: '700' },
  priceInputRow: { alignItems: 'center', backgroundColor: couleurs.inputFond, borderColor: couleurs.bordure, borderRadius: 12, borderWidth: 1, flexDirection: 'row', paddingHorizontal: 12 },
  priceInput: { color: couleurs.encre, flex: 1, fontSize: 15, minHeight: 46 },
  currency: { color: couleurs.attenue, fontSize: 14, fontWeight: '800' },
  stockRow: { alignItems: 'center', backgroundColor: couleurs.inputFond, borderRadius: 14, flexDirection: 'row', padding: 14 },
  stockCopy: { flex: 1, gap: 3 },
  help: { color: couleurs.attenue, fontSize: 12 },
  actions: { borderTopColor: couleurs.bordure, borderTopWidth: 1, flexDirection: 'row', gap: 10, paddingHorizontal: 18, paddingTop: 14 },
  resetButton: { alignItems: 'center', borderColor: couleurs.bordureForte, borderRadius: 13, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 50 },
  resetText: { color: couleurs.encre, fontSize: 14, fontWeight: '800' },
  applyButton: { alignItems: 'center', backgroundColor: couleurs.accent, borderRadius: 13, flex: 1.5, justifyContent: 'center', minHeight: 50 },
  applyText: { color: couleurs.accentTexte, fontSize: 14, fontWeight: '900' },
});
