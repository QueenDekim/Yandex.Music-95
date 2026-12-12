import { useEffect, useRef } from 'react';
import { listenToShell, postToShell, shellOrigin } from './shell';
import type { Track } from './api';

type Controls = {
  play: () => void; pause: () => void; previous: () => void; next: () => void; seek: (time: number) => void;
};

export function usePlayerMedia(
  track: Track | undefined, playing: boolean, position: number, duration: number,
  previous: boolean, next: boolean, controls: Controls,
) {
  const methods = useRef(controls);
  methods.current = controls;
  const active = !!track;
  const cover = track?.cover ?? track?.album?.cover;
  const title = track?.title;
  const artist = track?.artist;
  const album = track?.album?.title;
  const seconds = Math.floor(position);

  useEffect(() => {
    if (!active) return;
    const actions = (action: string, time?: number) => {
      switch (action) {
        case 'play': methods.current.play(); break;
        case 'pause': methods.current.pause(); break;
        case 'previous': if (previous) methods.current.previous(); break;
        case 'next': if (next) methods.current.next(); break;
        case 'seek': if (typeof time === 'number' && Number.isFinite(time)) methods.current.seek(time); break;
      }
    };
    const stop = listenToShell(event => {
      if (event.data?.kind === 'cld:media-action') actions(event.data.action, event.data.time);
    });
    const handlers: Partial<Record<MediaSessionAction, MediaSessionActionHandler>> = {
      play: () => actions('play'), pause: () => actions('pause'),
      previoustrack: previous ? () => actions('previous') : undefined,
      nexttrack: next ? () => actions('next') : undefined,
      seekto: details => actions('seek', details.seekTime),
    };
    for (const [action, handler] of Object.entries(handlers)) {
      try { navigator.mediaSession?.setActionHandler(action as MediaSessionAction, handler ?? null); }
      catch { /* Optional platform action. */ }
    }
    return () => {
      stop();
      for (const action of Object.keys(handlers)) {
        try { navigator.mediaSession?.setActionHandler(action as MediaSessionAction, null); }
        catch { /* Optional platform action. */ }
      }
    };
  }, [active, previous, next]);

  useEffect(() => {
    if (!navigator.mediaSession || typeof MediaMetadata === 'undefined') return;
    navigator.mediaSession.metadata = active ? new MediaMetadata({
      title, artist, album, artwork: cover ? [{ src: cover }] : [],
    }) : null;
    return () => { navigator.mediaSession.metadata = null; };
  }, [active, title, artist, album, cover]);

  useEffect(() => {
    if (navigator.mediaSession) {
      navigator.mediaSession.playbackState = active ? (playing ? 'playing' : 'paused') : 'none';
      navigator.mediaSession.setPositionState(active && Number.isFinite(duration) && duration > 0
        ? { duration, position: Math.max(0, Math.min(seconds, duration)), playbackRate: 1 } : undefined);
    }
    if (shellOrigin) postToShell({
      kind: 'cld:media-state',
      media: active ? { title, artist, album, cover, playing, position: seconds, duration, previous, next } : null,
    }, shellOrigin);
  }, [active, title, artist, album, cover, playing, seconds, duration, previous, next]);

  useEffect(() => () => {
    if (navigator.mediaSession) navigator.mediaSession.playbackState = 'none';
    if (shellOrigin) postToShell({ kind: 'cld:media-state', media: null }, shellOrigin);
  }, []);
}
