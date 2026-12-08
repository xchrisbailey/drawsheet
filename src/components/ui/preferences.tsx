import { createColorScheme, createLocalStorage, preferencesScript } from "@ui-sdk/core";
import { Preferences, usePreference } from "@ui-sdk/react/preferences";
import type { ReactNode } from "react";

export const colorScheme = createColorScheme({
  storage: createLocalStorage("color-scheme"),
  global: true,
});

export const colorSchemeScript = preferencesScript([colorScheme]);

export function AppPreferences({ children }: { children: ReactNode }) {
  return <Preferences preferences={[colorScheme]}>{children}</Preferences>;
}

export function useColorScheme() {
  return usePreference(colorScheme);
}
