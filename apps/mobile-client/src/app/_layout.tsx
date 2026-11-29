import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { AuthProvider } from '../auth/AuthProvider';
import { BadgesProvider } from '../state/BadgesProvider';
import { activePalette } from '../theme/palettes';

export default function RootLayout() {
  return (
    <AuthProvider>
      <BadgesProvider>
        <StatusBar style={activePalette.mode === 'light' ? 'dark' : 'light'} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: activePalette.fond },
          }}
        />
      </BadgesProvider>
    </AuthProvider>
  );
}
