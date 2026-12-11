import { tokens as win95 } from '@react95/core/themes/tokens/win95';
import { tokens as modernDark } from '@react95/core/themes/tokens/modernDark';

export type PlayerTheme = 'system' | 'light' | 'dark';

function variables(tokens: typeof win95) {
  return Object.fromEntries(
    ([['color', tokens.colors], ['shadow', tokens.shadows]] as const).flatMap(([group, entries]) =>
      Object.entries(entries).map(([name, value]) => [`--r95-${group}-${name}`, value])),
  );
}

export const themeStyles = {
  system: undefined,
  light: variables(win95),
  dark: variables({
    ...modernDark,
    colors: {
      ...modernDark.colors,
      anchor: '#a8c9ff', material: '#383b45', materialText: '#f0f1f5',
      materialTextDisabled: '#aaaebb', inputBackground: '#262831',
      headerBackground: '#273d75', headerText: '#fff',
    },
  }),
};
