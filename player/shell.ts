import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import '@react95/core/GlobalStyle';
import '@react95/core/themes/win95.css';
import { themeStyles } from './theme';

function parentOrigin() {
  const value = new URLSearchParams(location.search).get('shell');
  try { return value && new URL(value).origin === value ? value : undefined; }
  catch { return undefined; }
}

export const shellOrigin = parentOrigin();
const listeners = new Set<(event: MessageEvent) => void>();
const host = new MessageChannel();
host.port1.onmessage = event => {
  for (const listener of listeners) listener(event);
};
if (shellOrigin && window.parent !== window) {
  window.parent.postMessage({ kind: 'cld:connect', key: location.hash.slice(1) }, shellOrigin, [host.port2]);
}

export function listenToShell(listener: (event: MessageEvent) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function postToShell(message: object, origin: string) {
  if (origin === shellOrigin) host.port1.postMessage(message);
}

export type Translation = (ru: string, en: string) => string;

export function useShell() {
  const [language, setLanguage] = useState(navigator.language.startsWith('ru') ? 'ru' : 'en');
  useEffect(() => {
    const stop = listenToShell(({ data }) => {
      if (data?.kind === 'cld:settings') {
        setLanguage(data.language === 'ru' ? 'ru' : 'en');
        document.documentElement.lang = data.language === 'ru' ? 'ru' : 'en';
        const theme = data.theme === 'dark' ? 'dark' : 'light';
        document.documentElement.dataset.theme = theme;
        for (const [key, value] of Object.entries(themeStyles.dark)) {
          if (theme === 'dark') document.documentElement.style.setProperty(key, String(value));
          else document.documentElement.style.removeProperty(key);
        }
      }
    });
    if (shellOrigin) postToShell({ kind: 'cld:ready' }, shellOrigin);
    return stop;
  }, []);
  const t: Translation = useCallback((ru, en) => language === 'ru' ? ru : en, [language]);
  return { t, audio: { volume: 100, muted: false } };
}

export function useAppState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState(initial);
  const dirty = useRef(false);
  useEffect(() => {
    if (!shellOrigin) return;
    const stop = listenToShell(({ data }) => {
      if (data?.kind === 'cld:load-state' && data.key === key && data.value !== undefined && !dirty.current)
        setValue(data.value);
    });
    postToShell({ kind: 'cld:load-state', key }, shellOrigin);
    return stop;
  }, [key]);
  useEffect(() => {
    if (shellOrigin && dirty.current) postToShell({ kind: 'cld:save-state', key, value }, shellOrigin);
  }, [key, value]);
  return [value, next => { dirty.current = true; setValue(next); }];
}
