import { useCallback, useEffect, useRef } from 'react';
import { listenToShell, postToShell, shellOrigin } from './shell';

export type Account = { connected: boolean; profile: string; avatar?: string | null };
export type DeviceLogin = { pending: true; code: string; url: string; interval: number };
export type Collection = { id: string; title: string; cover?: string | null; artist?: string };
export type Track = Collection & { artist: string; artists?: Collection[]; duration: number; album: Collection | null; liked: boolean; available: boolean; original?: boolean };
export type Page<T> = { items: T[]; next: number; more: boolean };
export type TrackPage = Page<Track> & { total: number; artists?: Collection[]; artistFirst?: boolean };
export type Home = { recent: Track[]; recommended: Track[]; releases: Collection[] };
export type Wave = { wave: string; items: Track[] };
type Pending = { accept: (result: unknown) => void; reject: (error: Error) => void; timer: number };

export function useMusic(originals: boolean, plusRequired: () => string) {
  const pending = useRef(new Map<string, Pending>());
  const useOriginals = useRef(originals);
  useOriginals.current = originals;
  const onPlusRequired = useRef(plusRequired);
  onPlusRequired.current = plusRequired;
  useEffect(() => {
    const active = pending.current;
    const stop = listenToShell(({ data }) => {
      if (data?.kind !== 'cld:yandex-music-result') return;
      const request = active.get(data.id);
      if (!request) return;
      active.delete(data.id);
      clearTimeout(request.timer);
      if (data.error) request.reject(new Error(data.error === 'Yandex Plus required'
        ? onPlusRequired.current() : data.error));
      else request.accept(data.value);
    });
    return () => {
      stop();
      for (const request of active.values()) {
        clearTimeout(request.timer);
        request.reject(new Error('Window closed'));
      }
      active.clear();
    };
  }, []);
  return useCallback(<T,>(action: string, values: object = {}) => {
    if (!shellOrigin) return Promise.reject(new Error('Open this app in CLD/OS'));
    const origin = shellOrigin;
    const id = crypto.randomUUID();
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        pending.current.delete(id);
        reject(new Error('Yandex Music did not respond in time'));
      }, 28_000);
      pending.current.set(id, { timer, accept: value => resolve(value as T), reject });
      postToShell({ kind: 'cld:yandex-music', id, payload: { ...values, action, originals: useOriginals.current } }, origin);
    });
  }, []);
}

export type Music = ReturnType<typeof useMusic>;
