import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { couleurs } from '../commande/ui';
import { currentThemeMode, themeToggleSupported, toggleTheme, type ThemeMode } from '../theme/palettes';

/** Bouton ☀️/🌙 de bascule de thème. Web : bascule en direct (variables CSS, sans reload). */
export function ThemeToggle() {
  const [mode, setMode] = useState<ThemeMode>(() => currentThemeMode());
  if (!themeToggleSupported) return null;
  const dark = mode === 'dark';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={dark ? 'Passer en thème clair' : 'Passer en thème sombre'}
      onPress={() => setMode(toggleTheme())}
      style={styles.btn}
    >
      <Feather name={dark ? 'sun' : 'moon'} size={18} color={couleurs.accent} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { width: 38, height: 38, borderRadius: 12, backgroundColor: couleurs.inputFond, alignItems: 'center', justifyContent: 'center' },
});
