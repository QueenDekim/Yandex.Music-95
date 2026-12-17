import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Avatar } from '@react95/core/Avatar';
import { Button } from '@react95/core/Button';
import { Frame } from '@react95/core/Frame';
import { Input } from '@react95/core/Input';
import { List } from '@react95/core/List';
import { Range } from '@react95/core/Range';
import { shellOrigin, useAppState, useShell } from './shell';
import type { Translation } from './shell';
import { useMusic } from './api';
import { MusicIcon } from './icons';
import { AudioMixer, defaultEqualizer } from './audio';
import { Settings } from './settings';
import { DeviceCodeField, useDeviceClipboard } from './device-code';
import { usePlayerMedia } from './media-session';
import { themeStyles } from './theme';
import type { PlayerTheme } from './theme';
import type { Account, Collection, DeviceLogin, Home, Music, Page, Track, TrackPage, Wave } from './api';
import './style.css';

const discovery = {
  trends: ['Тренды', 'Trending', <MusicIcon name="trends"/>],
  books: ['Книги', 'Books', <MusicIcon name="books"/>],
  kids: ['Детям', 'Kids', <MusicIcon name="kids"/>],
  podcasts: ['Подкасты', 'Podcasts', <MusicIcon name="podcasts"/>],
} as const;
type Discovery = keyof typeof discovery;
type View = { kind: 'home' | 'albums' | 'liked' | 'settings' | Discovery } | { kind: 'playlist' | 'album' | 'artist'; item: Collection }
  | { kind: 'search'; query: string };
const discoveryKinds = Object.keys(discovery) as Discovery[];
const initialView: View = { kind: 'home' };
const labelTime = (time = 0) => {
  const seconds = Number.isFinite(time) ? Math.max(0, Math.floor(time)) : 0;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};
const problem = (error: unknown) => error instanceof Error ? error.message : 'Yandex Music is unavailable';

function Cover({ src, kind = 'record' }: { src?: string | null; kind?: 'record' | 'favorites' | 'library' }) {
  const [loaded, setLoaded] = useState<string>();
  const ready = !!src && loaded === src;
  return <span className={`cover cover-${kind}`} aria-hidden="true">
    <span className="cover-art"><i className="cover-sun"/><i className="cover-road"/></span>
    {src && <img key={src} src={src} alt="" loading="lazy" decoding="async" data-ready={ready}
      onLoad={() => setLoaded(src)} onError={() => setLoaded(undefined)}/>}
  </span>;
}

type TrackMenu = { track: Track; tracks: Track[]; source?: View; x: number; y: number; trigger: HTMLElement };
type RepeatMode = 'off' | 'queue' | 'track';
type PreparedTrack = { track: Track; deck: HTMLAudioElement; revision: number; switching: boolean };
const repeatModes: RepeatMode[] = ['off', 'queue', 'track'];

function shuffled<T>(items: T[]) {
  const order = [...items];
  for (let index = order.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [order[index], order[other]] = [order[other], order[index]];
  }
  return order;
}

function stopDeck(audio: HTMLAudioElement) {
  audio.pause();
  if (audio.hasAttribute('src')) {
    audio.removeAttribute('src');
    audio.load();
  }
}

function App() {
  const { t, audio } = useShell();
  const nativeClipboard = useDeviceClipboard();
  const [theme, setTheme] = useAppState<PlayerTheme>('ym-theme', 'system');
  const [originals, setOriginals] = useAppState('ym-originals', false);
  const [account, setAccount] = useState<Account>();
  const [device, setDevice] = useState<DeviceLogin>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [manual, setManual] = useState(false);
  const [requestingCode, setRequestingCode] = useState(false);
  const [token, setToken] = useState('');
  const [opening, setOpening] = useState(true);
  const music = useMusic(originals, () => {
    const message = t('Для входа нужна активная подписка Яндекс Плюс.', 'An active Yandex Plus subscription is required to sign in.');
    setAccount(undefined);
    setDevice(undefined);
    setNotice(message);
    return message;
  });

  const status = useCallback(async () => {
    setOpening(true);
    try { setAccount(await music<Account>('status')); }
    catch (error) { setNotice(problem(error)); }
    finally { setOpening(false); }
  }, [music]);
  useEffect(() => { void status(); }, [status]);
  useEffect(() => {
    if (!device) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void music<DeviceLogin | Account>('login-poll').then(result => {
        if (!active) return;
        if ('pending' in result) setDevice(result);
        else { setDevice(undefined); setAccount(result); setNotice(''); }
      }, error => {
        if (active) { setDevice(undefined); setNotice(problem(error)); }
      });
    }, device.interval * 1000);
    return () => { active = false; clearTimeout(timer); };
  }, [device, music]);

  async function authenticate(action: 'login-start' | 'connect' | 'disconnect' | 'login-cancel') {
    setBusy(true);
    if (action === 'login-start') setRequestingCode(true);
    setNotice('');
    try {
      if (action === 'login-start') setDevice(await music<DeviceLogin>(action));
      else if (action === 'connect') {
        const value = token.trim();
        setToken('');
        setAccount(await music<Account>(action, { token: value }));
        setDevice(undefined);
      } else {
        if (action === 'login-cancel') setDevice(undefined);
        await music(action);
        if (action === 'disconnect') setAccount({ connected: false, profile: '' });
      }
    } catch (error) {
      setNotice(action === 'login-start'
        ? `${t('Не удалось получить код входа.', 'Could not get a sign-in code.')} ${problem(error)}` : problem(error));
    } finally {
      setRequestingCode(false);
      setBusy(false);
    }
  }

  return <Frame className="mixtape" data-player-theme={theme} style={themeStyles[theme]}
    onContextMenu={(event: MouseEvent) => event.preventDefault()}>
    {account?.connected ? <Library music={music} account={account} audioLevel={audio.muted ? 0 : audio.volume / 100}
      originals={originals} setOriginals={setOriginals} theme={theme} setTheme={setTheme}
      t={t} connectionNotice={notice} reconnect={() => void status()} disconnect={() => void authenticate('disconnect')}
      disconnecting={busy}/>
      : <div className="connect"><Frame className="credentials">
        <h1>{t('Вход в Яндекс Музыку', 'Sign in to Yandex Music')}</h1>
        {opening ? <p role="status">{t('Подключение…', 'Connecting…')}</p> : device ? <>
          <p>{t('Введи этот код на странице Яндекса', 'Enter this code on the Yandex page')}</p>
          <DeviceCodeField key={device.code} code={device.code} t={t} nativeClipboard={nativeClipboard}/>
        <div className="connect-actions">
            <Button as="a" className="icon-label" href={device.url} target="_blank" rel="noopener noreferrer">
              <MusicIcon name="link"/>{t('Открыть Яндекс ID', 'Open Yandex ID')}</Button>
            <Button className="icon-label" disabled={busy} onClick={() => void authenticate('login-cancel')}>
              <MusicIcon name="cancel"/>{t('Отмена', 'Cancel')}</Button>
          </div>
          <p role="status">{t('Ожидание подтверждения входа…', 'Waiting for sign-in confirmation…')}</p>
        </> : <>
          <p>{t('Войди, чтобы открыть свою медиатеку и слушать музыку.', 'Sign in to open your library and play music.')}</p>
          <div className="connect-actions"><Button className="icon-label" disabled={busy} onClick={() => void authenticate('login-start')}>
            <MusicIcon name="key"/>{t('Войти через Яндекс', 'Sign in with Yandex')}</Button>
            <Button className="icon-label" disabled={busy} onClick={() => setManual(value => !value)}>
              <MusicIcon name="key"/>{t('OAuth-токен', 'OAuth token')}</Button></div>
          {requestingCode && <p role="status">{t('Запрашиваем код у Яндекса…', 'Requesting a code from Yandex…')}</p>}
          {manual && <>
            <label>{t('Токен Яндекс Музыки', 'Yandex Music token')}<Input type="password" autoComplete="off" maxLength={2048}
              value={token} onChange={event => setToken(event.currentTarget.value)}
              onKeyDown={event => { if (event.key === 'Enter' && token.trim() && !busy) void authenticate('connect'); }}/></label>
            <Button className="icon-label" disabled={!token.trim() || busy} onClick={() => void authenticate('connect')}>
              <MusicIcon name="check"/>{t('Подключить', 'Connect')}</Button>
          </>}
        </>}
        {notice && <p role="alert">{notice}</p>}
      </Frame></div>}
  </Frame>;
}

function Library({ music, account, audioLevel, t, connectionNotice, reconnect, disconnect, disconnecting,
  originals, setOriginals, theme, setTheme }: {
  music: Music; account: Account; audioLevel: number; t: Translation; connectionNotice: string; reconnect: () => void;
  disconnect: () => void; disconnecting: boolean;
  originals: boolean; setOriginals: (enabled: boolean) => void;
  theme: PlayerTheme; setTheme: (theme: PlayerTheme) => void;
}) {
  const [history, setHistory] = useState<View[]>([initialView]);
  const view = history.at(-1)!;
  const [query, setQuery] = useState('');
  const [playlists, setPlaylists] = useState<Collection[]>([]);
  const [playlistNext, setPlaylistNext] = useState<number>();
  const [playlistBusy, setPlaylistBusy] = useState(false);
  const [playlistsLoaded, setPlaylistsLoaded] = useState(false);
  const [home, setHome] = useState<Home>();
  const [albums, setAlbums] = useState<Collection[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [total, setTotal] = useState<number>();
  const [foundArtists, setFoundArtists] = useState<Collection[]>([]);
  const [artistFirst, setArtistFirst] = useState(false);
  const [next, setNext] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [listError, setListError] = useState('');
  const [queue, setQueue] = useState<Track[]>([]);
  const [selected, setSelected] = useState<Track>();
  const [playing, setPlaying] = useState(false);
  const [opening, setOpening] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useAppState('ym-volume', 75);
  const [savedRepeat, setRepeat] = useAppState<RepeatMode | boolean>('ym-repeat', 'off');
  const repeat = savedRepeat === true ? 'queue' : savedRepeat || 'off';
  const [shuffle, setShuffle] = useAppState('ym-shuffle', false);
  const [equalizer, setEqualizer] = useAppState('ym-equalizer', defaultEqualizer);
  const [overlap, setOverlap] = useAppState('ym-crossfade-ms', 300);
  const [saving, setSaving] = useState<string>();
  const [muted, setMuted] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [showMobileLibrary, setShowMobileLibrary] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [wavePending, setWavePending] = useState(false);
  const [trackMenu, setTrackMenu] = useState<TrackMenu>();
  const menu = useRef<HTMLDivElement>(null);
  const activeWave = useRef<string>();
  const playbackWave = useRef<string>();
  const reportedPlayback = useRef(false);
  const expandButton = useRef<HTMLButtonElement>(null);
  const firstDeck = useRef<HTMLAudioElement>(null);
  const secondDeck = useRef<HTMLAudioElement>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const mixer = useRef<AudioMixer>();
  const prepared = useRef<PreparedTrack>();
  const waveRefill = useRef<{ wave: string; revision: number; pending: boolean }>();
  const fadeEnd = useRef<number>();
  const tick = useRef<() => void>(() => {});
  const originalQueue = useRef<Track[]>([]);
  const revision = useRef(0);
  const results = useRef<HTMLElement>(null);
  const loadBoundary = useRef<HTMLDivElement>(null);
  const queueView = useRef<View>();
  const inView = useRef(view);
  inView.current = view;

  const loadPlaylists = useCallback(async (offset: number) => {
    setPlaylistBusy(true);
    try {
      const page = await music<Page<Collection>>('playlists', { offset });
      setPlaylists(current => offset ? [...current, ...page.items] : page.items);
      setPlaylistNext(page.more ? page.next : undefined);
      setPlaylistsLoaded(true);
    } catch (error) { setNotice(problem(error)); }
    finally { setPlaylistBusy(false); }
  }, [music]);
  useEffect(() => { void loadPlaylists(0); }, [loadPlaylists]);

  const load = useCallback(async (destination: View, offset: number) => {
    setBusy(true);
    setListError('');
    try {
      if (destination.kind === 'settings') {
        return;
      } else if (destination.kind === 'home') {
        const content = await music<Home>('home');
        if (inView.current === destination) setHome(content);
      } else if (['albums', 'books', 'kids', 'podcasts'].includes(destination.kind)) {
        const page = await music<Page<Collection>>(destination.kind, { offset });
        if (inView.current !== destination) return;
        setAlbums(current => offset ? [...current, ...page.items] : page.items);
        setNext(page.more ? page.next : undefined);
      } else {
        const values = destination.kind === 'search' ? { query: destination.query }
          : 'item' in destination ? { [destination.kind]: destination.item.id } : {};
        const page = await music<TrackPage>(destination.kind, { offset, ...values });
        if (inView.current !== destination) return;
        setTracks(current => offset ? [...current, ...page.items] : page.items);
        setTotal(page.total);
        if (!offset) {
          setFoundArtists(page.artists ?? []);
          setArtistFirst(!!page.artistFirst);
        }
        setNext(page.more ? page.next : undefined);
        if (offset && queueView.current === destination) {
          const known = new Set(originalQueue.current.map(track => track.id));
          const added = page.items.filter(track => track.available && !known.has(track.id));
          originalQueue.current = [...originalQueue.current, ...added];
          setQueue(current => {
            const ids = new Set(current.map(track => track.id));
            return [...current, ...added.filter(track => !ids.has(track.id))];
          });
        }
      }
    } catch (error) {
      if (inView.current === destination) setListError(problem(error));
    } finally { if (inView.current === destination) setBusy(false); }
  }, [music]);
  useEffect(() => {
    setAlbums([]); setTracks([]); setNext(undefined); setTotal(undefined); setFoundArtists([]);
    setArtistFirst(false); setTrackMenu(undefined);
    if (results.current) results.current.scrollTop = 0;
    void load(view, 0);
  }, [view, load]);
  useEffect(() => {
    const root = results.current;
    const boundary = loadBoundary.current;
    if (!root || !boundary || busy || listError || next === undefined) return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      void load(view, next);
    }, { root, rootMargin: '0px 0px 140px' });
    observer.observe(boundary);
    return () => observer.disconnect();
  }, [busy, listError, load, next, view]);
  const outputVolume = muted ? 0 : Math.max(0, Math.min(1, volume / 100 * audioLevel));
  useEffect(() => {
    const decks = [firstDeck.current!, secondDeck.current!];
    player.current = decks[0];
    return () => {
      revision.current++;
      window.clearTimeout(fadeEnd.current);
      decks.forEach(stopDeck);
      void mixer.current?.close().catch(() => {});
    };
  }, []);
  useEffect(() => { mixer.current?.configure(outputVolume, equalizer); }, [outputVolume, equalizer]);
  useEffect(() => {
    if (!playing || !overlap) return;
    const timer = window.setInterval(() => tick.current(), 40);
    return () => window.clearInterval(timer);
  }, [playing, overlap]);

  function navigate(destination: View) {
    setShowMobileLibrary(false);
    setExpanded(false);
    setHistory(current => [...current, destination]);
  }
  function search() { if (query.trim()) navigate({ kind: 'search', query: query.trim() }); }

  function deckIndex(audio: HTMLAudioElement) { return audio === firstDeck.current ? 0 : 1; }

  function standby() { return player.current === firstDeck.current ? secondDeck.current! : firstDeck.current!; }

  function ensureMixer() {
    if (!mixer.current) mixer.current = new AudioMixer([firstDeck.current!, secondDeck.current!]);
    mixer.current.configure(outputVolume, equalizer);
    void mixer.current.resume().catch(() => {});
  }

  function resetStandby() {
    window.clearTimeout(fadeEnd.current);
    fadeEnd.current = undefined;
    prepared.current = undefined;
    stopDeck(standby());
    if (player.current) mixer.current?.select(deckIndex(player.current));
  }

  async function resolveAudio(track: Track) {
    const result = await music<{ url: string }>('play', { track: track.id });
    if (!/^\/api\/store\/yandex-music\/audio\/[A-Za-z0-9_-]{32}$/.test(result.url))
      throw new Error(t('Сервер вернул неверный адрес аудио', 'The server returned an invalid audio address'));
    return new URL(result.url, shellOrigin).href;
  }

  async function downloadTrack(track: Track) {
    try {
      const path = new URL(await resolveAudio(track)).pathname;
      const title = [track.artist, track.title].filter(Boolean).join(' - ');
      const name = title.replace(/[<>:"/\\|?*\p{Cc}]/gu, '_').slice(0, 100).trim();
      await music('save-download', { path, name: (name || track.id) + '.mp3' });
    } catch (error) {
      setNotice(problem(error));
    }
  }

  function selectTrack(track: Track, wave?: string) {
    activeWave.current = wave;
    playbackWave.current = wave;
    reportedPlayback.current = false;
    setPosition(0);
    setDuration(track.duration);
    setSelected(track);
  }

  async function play(track: Track, from: Track[], source?: View, wave?: string) {
    const audio = player.current;
    if (!audio || !shellOrigin || !track.available) return;
    const attempt = ++revision.current;
    setNotice('');
    setOpening(true);
    try {
      ensureMixer();
      resetStandby();
      stopDeck(audio);
      selectTrack(track, wave);
      queueView.current = source;
      if (from !== queue) {
        const available = from.filter(item => item.available);
        originalQueue.current = available;
        setQueue(shuffle && !wave ? [track, ...shuffled(available.filter(item => item.id !== track.id))] : available);
      }
      const url = await resolveAudio(track);
      if (attempt !== revision.current) return;
      audio.src = url;
      await audio.play();
    } catch (error) {
      if (attempt === revision.current) setNotice(problem(error));
    } finally { if (attempt === revision.current) setOpening(false); }
  }

  function waveFeedback(event: 'started' | 'finished' | 'skipped') {
    if (!playbackWave.current || !selected || !player.current) return;
    void music('wave-feedback', { wave: playbackWave.current, track: selected.id, event,
      seconds: Math.min(86400, Math.max(0, Math.floor(player.current.currentTime))) }).catch(() => {});
  }
  useEffect(() => {
    if (playing && selected && !reportedPlayback.current) {
      reportedPlayback.current = true;
      waveFeedback('started');
    }
  }, [playing, selected]);

  async function loadWave(track?: Track, continuation?: string) {
    if (opening || wavePending) return;
    const attempt = ++revision.current;
    setWavePending(true);
    setNotice('');
    try {
      if (!continuation && !player.current?.currentSrc) ensureMixer();
      const { wave, items } = await music<Wave>('wave', { track: track?.id, wave: continuation });
      if (attempt !== revision.current) return;
      const audio = player.current;
      if (!continuation && selected && audio?.currentSrc && !audio.ended && !audio.error) {
        activeWave.current = wave;
        queueView.current = undefined;
        originalQueue.current = [selected, ...items.filter(item => item.available && item.id !== selected.id)];
        setQueue(originalQueue.current);
        return;
      }
      const first = items.find(item => item.available);
      if (first) await play(first, continuation ? [...queue, ...items].slice(-150) : items, undefined, wave);
    } catch (error) {
      if (attempt === revision.current) setNotice(problem(error));
    } finally { setWavePending(false); }
  }

  function nextTrack(step: number) {
    const index = queue.findIndex(track => track.id === selected?.id);
    return queue[index + step] ?? (!activeWave.current && repeat === 'queue' && step > 0 ? queue[0] : undefined);
  }

  function changeShuffle() {
    const enabled = !shuffle;
    setShuffle(enabled);
    if (!selected || activeWave.current) return;
    resetStandby();
    const index = queue.findIndex(track => track.id === selected.id);
    const played = queue.slice(0, index + 1);
    const used = new Set(played.map(track => track.id));
    setQueue([...played, ...(enabled ? shuffled(queue.slice(index + 1)) : originalQueue.current.filter(track => !used.has(track.id)))]);
  }

  async function switchToPrepared(item: PreparedTrack, remaining: number) {
    const outgoing = player.current;
    if (!outgoing || item.switching) return;
    item.switching = true;
    try {
      await item.deck.play();
      if (prepared.current !== item || revision.current !== item.revision) {
        if (prepared.current === item) resetStandby();
        return;
      }
      const seconds = Math.max(0, Math.min(remaining, outgoing.duration - outgoing.currentTime));
      waveFeedback('finished');
      prepared.current = undefined;
      player.current = item.deck;
      selectTrack(item.track, activeWave.current);
      setPlaying(true);
      if (seconds > 0) {
        mixer.current?.crossfade(deckIndex(outgoing), deckIndex(item.deck), seconds);
        fadeEnd.current = window.setTimeout(resetStandby, seconds * 1000 + 30);
      } else resetStandby();
    } catch {
      if (prepared.current === item) {
        resetStandby();
        if (outgoing.ended) shift(1, true);
      }
    }
  }

  function prepareWaveBatch(wave: string, audio: HTMLAudioElement) {
    if (waveRefill.current?.wave === wave && waveRefill.current.revision === revision.current) return;
    const request = { wave, revision: revision.current, pending: true };
    waveRefill.current = request;
    void music<Wave>('wave', { wave }).then(({ items }) => {
      if (revision.current !== request.revision || activeWave.current !== wave) return;
      const tracks = items.filter(item => item.available);
      if (!tracks.length) return;
      const extended = [...queue, ...tracks].slice(-150);
      if (audio.ended) {
        void play(tracks[0], extended, undefined, wave);
      } else {
        originalQueue.current = extended;
        setQueue(extended);
      }
    }).catch(error => {
      if (revision.current === request.revision && activeWave.current === wave && audio.ended) {
        setNotice(problem(error));
      }
    }).finally(() => { request.pending = false; });
  }

  tick.current = () => {
    const audio = player.current;
    const upcoming = nextTrack(1);
    if (!audio || audio.paused || !Number.isFinite(audio.duration) || !overlap || opening
      || wavePending || repeat === 'track' || upcoming?.id === selected?.id || fadeEnd.current !== undefined) return;
    const remaining = audio.duration - audio.currentTime;
    if (remaining > 12) return;
    if (!upcoming) {
      if (activeWave.current) prepareWaveBatch(activeWave.current, audio);
      return;
    }
    const cached = prepared.current;
    if (cached?.track.id === upcoming.id && cached.revision === revision.current) {
      if (cached.deck.readyState >= 3 && remaining <= overlap / 1000) void switchToPrepared(cached, remaining);
      return;
    }
    resetStandby();
    const item = { track: upcoming, deck: standby(), revision: revision.current, switching: false };
    prepared.current = item;
    void resolveAudio(upcoming).then(url => {
      if (prepared.current === item && revision.current === item.revision) item.deck.src = url;
    }).catch(() => {});
  };

  function shift(step: number, ended = false) {
    if (!selected || !queue.length || opening) return;
    if (ended && prepared.current?.switching) return;
    if (ended && repeat === 'track' && player.current) {
      waveFeedback('finished');
      reportedPlayback.current = false;
      player.current.currentTime = 0;
      void player.current.play().catch(error => setNotice(problem(error)));
      return;
    }
    const next = nextTrack(step);
    if (ended && next && prepared.current?.track.id === next.id && prepared.current.revision === revision.current
      && prepared.current.deck.readyState >= 3) {
      void switchToPrepared(prepared.current, 0);
      return;
    }
    waveFeedback(ended ? 'finished' : 'skipped');
    if (wavePending) return;
    const wave = activeWave.current;
    if (next) void play(next, queue, queueView.current, wave);
    else if (wave && step > 0 && !(ended && waveRefill.current?.pending
      && waveRefill.current.wave === wave && waveRefill.current.revision === revision.current)) {
      void loadWave(undefined, wave);
    }
  }

  async function favorite(track: Track) {
    if (saving) return;
    const destination = view;
    setSaving(track.id);
    try {
      const { liked } = await music<{ liked: boolean }>('like', { track: track.id, liked: !track.liked });
      const update = (item: Track) => item.id === track.id ? { ...item, liked } : item;
      const showingFavorites = inView.current === destination && destination.kind === 'liked';
      setTracks(current => {
        if (!showingFavorites) return current.map(update);
        if (!liked) return current.filter(item => item.id !== track.id);
        if (current.some(item => item.id === track.id)) return current.map(update);
        return [update(track), ...current];
      });
      if (showingFavorites && liked !== track.liked) {
        setTotal(current => current === undefined ? current : Math.max(0, current + (liked ? 1 : -1)));
      }
      setSelected(current => current && update(current));
      setQueue(current => current.map(update));
      setHome(current => current && { ...current, recent: current.recent.map(update), recommended: current.recommended.map(update) });
      originalQueue.current = originalQueue.current.map(update);
      if (prepared.current?.track.id === track.id) prepared.current.track = update(prepared.current.track);
    } catch (error) { setNotice(problem(error)); }
    finally { setSaving(undefined); }
  }
  function showTrackMenu(event: MouseEvent<HTMLElement>, track: Track, items: Track[], source?: View) {
    event.preventDefault();
    const anchor = event.currentTarget.getBoundingClientRect();
    const fromPointer = event.type === 'contextmenu' && (event.clientX !== 0 || event.clientY !== 0);
    const trigger = event.currentTarget.matches('button') ? event.currentTarget
      : event.currentTarget.querySelector<HTMLButtonElement>('.track-menu-button') ?? event.currentTarget;
    setTrackMenu({ track, tracks: items, source, trigger,
      x: fromPointer ? event.clientX : anchor.left, y: fromPointer ? event.clientY : anchor.bottom });
  }

  useEffect(() => {
    if (!trackMenu || !menu.current) return;
    const surface = menu.current;
    const { width, height } = surface.getBoundingClientRect();
    surface.style.left = `${Math.max(4, Math.min(trackMenu.x, window.innerWidth - width - 4))}px`;
    surface.style.top = `${Math.max(4, Math.min(trackMenu.y, window.innerHeight - height - 4))}px`;
    surface.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus({ preventScroll: true });
    const dismiss = (event: PointerEvent) => {
      if (!surface.contains(event.target as Node)) setTrackMenu(undefined);
    };
    const close = () => setTrackMenu(undefined);
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
        trackMenu.trigger.focus({ preventScroll: true });
      } else if (event.key === 'Tab') {
        close();
        trackMenu.trigger.focus({ preventScroll: true });
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', key, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
    };
  }, [trackMenu]);

  function closeExpanded() {
    setExpanded(false);
    expandButton.current?.focus({ preventScroll: true });
  }

  function artistLinks(track: Track) {
    return track.artists?.length ? track.artists.map((artist, index) => <span key={artist.id}>
      {index > 0 && ', '}
      <Button className="artist-link" onClick={() => navigate({ kind: 'artist', item: artist })}>{artist.title}</Button>
    </span>) : track.artist;
  }
  const context = 'item' in view ? view.item : undefined;
  const titles = {
    home: t('Главная', 'Home'), albums: t('Мои альбомы', 'Saved Albums'), liked: t('Мне нравится', 'Liked Songs'),
    settings: t('Настройки', 'Settings'),
    trends: t(discovery.trends[0], discovery.trends[1]), books: t(discovery.books[0], discovery.books[1]),
    kids: t(discovery.kids[0], discovery.kids[1]), podcasts: t(discovery.podcasts[0], discovery.podcasts[1]),
  };
  const title = 'item' in view ? view.item.title : view.kind === 'search' ? view.query : titles[view.kind];
  const category = {
    home: t('Моя музыка', 'My music'), albums: t('Медиатека', 'Library'), liked: t('Личная коллекция', 'Your collection'),
    search: t('Результаты поиска', 'Search results'), playlist: t('Плейлист', 'Playlist'), album: t('Альбом', 'Album'),
    artist: t('Исполнитель', 'Artist'),
    settings: t('Настройки', 'Settings'),
    trends: t('Чарт Яндекс Музыки', 'Yandex Music chart'), books: t('Аудиокниги', 'Audiobooks'),
    kids: t('Музыка и истории', 'Music and stories'), podcasts: t('Подборки редакции', 'Editors’ picks'),
  }[view.kind];
  const coverKind = view.kind === 'liked' ? 'favorites' : 'library';
  const first = tracks.find(track => track.available);
  const collectionCover = context?.cover ?? first?.cover ?? first?.album?.cover;
  const currentIndex = queue.findIndex(track => track.id === selected?.id);
  const unavailable = !selected || opening;
  const canPrevious = !unavailable && !wavePending && currentIndex > 0;
  const canNext = !unavailable && !wavePending && !!(nextTrack(1) || activeWave.current);
  function resume() {
    const audio = player.current;
    if (unavailable || !selected || !audio) return;
    if (!audio.getAttribute('src') || audio.error) void play(selected, queue, queueView.current, activeWave.current);
    else {
      ensureMixer();
      void audio.play().catch(error => setNotice(problem(error)));
    }
  }
  function pause() { resetStandby(); player.current?.pause(); }
  function seek(time: number) {
    const audio = player.current;
    if (unavailable || !audio?.getAttribute('src')) return;
    if (fadeEnd.current !== undefined || prepared.current?.switching) resetStandby();
    audio.currentTime = Math.max(0, Math.min(time, duration));
    setPosition(audio.currentTime);
  }
  usePlayerMedia(selected, playing, position, duration, canPrevious, canNext,
    { play: resume, pause, previous: () => shift(-1), next: () => shift(1), seek });
  const error = notice || listError || connectionNotice;
  const transportLabel = playing ? t('Пауза', 'Pause') : t('Воспроизвести', 'Play');
  const favoriteLabel = selected?.liked ? t('Убрать из избранного', 'Remove from Liked Songs')
    : t('Добавить в избранное', 'Add to Liked Songs');
  const repeatLabel = {
    off: t('Повтор выключен', 'Repeat off'), queue: t('Повтор плейлиста', 'Repeat playlist'),
    track: t('Повтор одного трека', 'Repeat one track'),
  }[repeat];
  const expandLabel = expanded ? t('Свернуть плеер', 'Collapse player') : t('Развернуть плеер', 'Expand player');
  const initials = account.profile.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const searchArtists = foundArtists.length > 0 && <section className="search-artists">
    <h2 className="shelf-title">{t('Исполнители', 'Artists')}</h2>
    <div className="albums">{foundArtists.map(artist => <Button key={artist.id}
      onClick={() => navigate({ kind: 'artist', item: artist })}><Cover src={artist.cover}/><strong>{artist.title}</strong></Button>)}</div>
  </section>;
  function trackShelf(label: string, items: Track[]) {
    if (!items.length) return null;
    return <section><h2 className="shelf-title">{label}</h2><div className="albums">
      {items.map(track => <div className="track-card" key={track.id}
        onContextMenu={event => showTrackMenu(event, track, items)}>
        <Button disabled={!track.available || opening} onClick={() => void play(track, items)}>
          <Cover src={track.cover}/><strong>{track.title}</strong><span>{track.artist}</span>
        </Button>
        <Button className="icon-only track-menu-button" aria-label={t('Действия с треком', 'Track actions')}
          aria-haspopup="menu" onClick={(event: MouseEvent<HTMLButtonElement>) => showTrackMenu(event, track, items)}>
          <MusicIcon name="menu"/></Button>
      </div>)}
    </div></section>;
  }
  function menuAction(action: () => void) {
    trackMenu?.trigger.focus({ preventScroll: true });
    setTrackMenu(undefined);
    action();
  }
  return <>
    <div className={`library${showQueue ? ' queue-open' : ''}${showMobileLibrary ? ' mobile-library-open' : ''}`} hidden={expanded}>
      <div id="music-library" className="music-sidebar">
      <nav className="navigation" aria-label={t('Медиатека', 'Music library')}>
        <Button className="nav-item" aria-current={view.kind === 'home' ? 'page' : undefined}
          onClick={() => navigate({ kind: 'home' })}><MusicIcon name="home"/>{t('Главная', 'Home')}</Button>
        {discoveryKinds.map(kind => <Button key={kind} className="nav-item"
          aria-current={view.kind === kind ? 'page' : undefined} onClick={() => navigate({ kind })}>
          {discovery[kind][2]}{t(discovery[kind][0], discovery[kind][1])}
        </Button>)}
        <h2>{t('Коллекция', 'Collection')}</h2>
        <Button className="nav-item" aria-current={view.kind === 'albums' ? 'page' : undefined}
          onClick={() => navigate({ kind: 'albums' })}><MusicIcon name="library"/>{t('Мои альбомы', 'Saved Albums')}</Button>
        <Button className="nav-item" aria-current={view.kind === 'liked' ? 'page' : undefined}
          onClick={() => navigate({ kind: 'liked' })}><MusicIcon name="heart"/>{t('Мне нравится', 'Liked Songs')}</Button>
        <h2>{t('Плейлисты', 'Playlists')}</h2>
        {playlistsLoaded && playlists.length === 0 && <p className="empty-playlists">
          {t('Кажется, тут пока ничего нет', 'Looks like there’s nothing here yet')}</p>}
        {playlists.map(item => <Button className="nav-item" key={item.id}
          aria-current={view.kind === 'playlist' && view.item.id === item.id ? 'page' : undefined}
          title={item.title} onClick={() => navigate({ kind: 'playlist', item })}><MusicIcon name="playlist"/>{item.title}</Button>)}
        {playlistNext !== undefined && <Button className="icon-label" disabled={playlistBusy} onClick={() => void loadPlaylists(playlistNext)}>
          <MusicIcon name="more"/>{t('Ещё плейлисты', 'More playlists')}</Button>}
      </nav>
      <Button className="nav-item settings-link" aria-current={view.kind === 'settings' ? 'page' : undefined}
        onClick={() => navigate({ kind: 'settings' })}><MusicIcon name="settings"/>{titles.settings}</Button>
      <div className="sidebar-account">
        <div className="profile-summary">
          <Avatar size="28px" src={avatarFailed ? undefined : account.avatar ?? undefined} alt=""
            onError={() => setAvatarFailed(true)}>{initials}</Avatar>
          <strong title={account.profile}>{account.profile || t('Аккаунт Яндекса', 'Yandex account')}</strong>
        </div>
        <Button className="icon-only sign-out" disabled={disconnecting} onClick={disconnect}
          aria-label={t('Выйти', 'Sign out')} title={t('Выйти', 'Sign out')}><MusicIcon name="exit"/></Button>
      </div>
      </div>
      <div className="collection">
        <div className="toolbar">
          <Button className="icon-only mobile-library-toggle" aria-label={t('Медиатека', 'Music library')}
            aria-controls="music-library" aria-expanded={showMobileLibrary}
            onClick={() => { setShowQueue(false); setShowMobileLibrary(value => !value); }}><MusicIcon name="menu"/></Button>
          <Button className="icon-only" aria-label={t('Назад', 'Back')} title={t('Назад', 'Back')} disabled={history.length < 2}
            onClick={() => setHistory(current => current.slice(0, -1))}><MusicIcon name="back"/></Button>
          <Input aria-label={t('Поиск треков и исполнителей', 'Search tracks and artists')} placeholder={t('Трек или исполнитель', 'Track or artist')}
            value={query} maxLength={180} onChange={event => setQuery(event.currentTarget.value)}
            onKeyDown={event => { if (event.key === 'Enter') search(); }}/>
          <Button className="icon-only" aria-label={t('Поиск', 'Search')} title={t('Поиск', 'Search')}
            disabled={!query.trim()} onClick={search}><MusicIcon name="search"/></Button>
        </div>
        <section className="results" ref={results} aria-label={title} aria-busy={busy}>
          {view.kind === 'settings' ? <Settings t={t} music={music} theme={theme} setTheme={setTheme}
            equalizer={equalizer} setEqualizer={setEqualizer}
            originals={originals} setOriginals={value => {
              resetStandby();
              setOriginals(value);
            }}
            overlap={overlap} setOverlap={value => {
              if (!value) resetStandby();
              setOverlap(value);
            }}/> : view.kind === 'home' ? <>
            <section className="wave-hero" aria-label={t('Моя волна', 'My Wave')}>
              <h1>{t('Моя волна', 'My Wave')}</h1>
              <Button className="icon-label" disabled={opening || wavePending} onClick={() => void loadWave()}>
                <MusicIcon name="play"/>{t('Включить Мою волну', 'Start My Wave')}</Button>
            </section>
            <div className="home-links">
              <Button className="icon-label" onClick={() => navigate({ kind: 'liked' })}>
                <MusicIcon name="heart"/>{titles.liked}</Button>
              <Button className="icon-label" onClick={() => navigate({ kind: 'trends' })}>
                <MusicIcon name="trends"/>{titles.trends}</Button>
            </div>
            {home && <>
              {trackShelf(t('Недавно слушали', 'Recently played'), home.recent)}
              {trackShelf(t('Для вас', 'For you'), home.recommended)}
              {!!home.releases.length && <section><h2 className="shelf-title">{t('Новые релизы', 'New releases')}</h2>
                <div className="albums">{home.releases.map(item => <Button key={item.id}
                  onClick={() => navigate({ kind: 'album', item })}>
                  <Cover src={item.cover}/><strong>{item.title}</strong><span>{item.artist}</span></Button>)}</div>
              </section>}
            </>}
          </> : <div className="collection-title">
            {collectionCover && <Cover src={collectionCover} kind={coverKind}/>}
            <div><span className="eyebrow">{category}</span><h1>{title}</h1>
              {context?.artist && <div className="collection-artist">{context.artist}</div>}
              {total !== undefined && <small>{t('Треков в списке', 'Tracks listed')} · {total}</small>}
            </div>
          </div>}
          {view.kind === 'search' && (artistFirst ? searchArtists : first && foundArtists.length > 0 && <>
            {trackShelf(t('Лучший результат', 'Top result'), [first])}{searchArtists}
          </>)}
          {first && view.kind !== 'search' && <div className="collection-actions"><Button className="icon-label" disabled={opening}
            onClick={() => void play(first, tracks, view)}><MusicIcon name="play"/>{t('Воспроизвести', 'Play collection')}</Button></div>}
          {(view.kind === 'albums' || !!albums.length) &&
            <div className="albums">
              {view.kind === 'albums' && <Button onClick={() => navigate({ kind: 'liked' })}>
                <Cover kind="favorites"/><strong>{titles.liked}</strong></Button>}
              {albums.map(item => <Button key={item.id}
              title={item.title} onClick={() => navigate({ kind: 'album', item })}>
              <Cover src={item.cover}/><strong>{item.title}</strong><span>{item.artist}</span></Button>)}</div>}
          {!!tracks.length && <table><thead><tr><th scope="col" className="row-index" aria-label={t('Воспроизведение', 'Playback')}/>
            <th scope="col">{t('Трек', 'Track')}</th><th scope="col" className="album-column">{t('Альбом', 'Album')}</th>
            <th scope="col">{t('Время', 'Time')}</th><th scope="col" aria-label={t('Действия', 'Actions')}/></tr></thead>
            <tbody>{tracks.map((track, index) => <tr key={track.id + ':' + index} className={track.id === selected?.id ? 'playing' : undefined}
              onContextMenu={event => showTrackMenu(event, track, tracks, view)}>
              <td className="row-index"><Button className="row-play" disabled={!track.available || opening}
                aria-label={t('Включить ', 'Play ') + track.title} onClick={() => void play(track, tracks, view)}>
                <MusicIcon name="play"/>
              </Button></td>
              <td><strong>{track.title}</strong>{originals && track.original &&
                <span className="original-mark" title={t('Оригинальная версия из F_ckCensor', 'Original version from F_ckCensor')}>
                  {t('Оригинал', 'Original')}</span>}<small>{track.artist}</small></td>
              <td className="album-column">{track.album && <Button className="album-link icon-label"
                onClick={() => navigate({ kind: 'album', item: track.album! })}>
                <MusicIcon name="album"/><span>{track.album.title}</span></Button>}</td>
              <td>{labelTime(track.duration)}</td>
              <td><Button className="like-track" disabled={saving === track.id}
                aria-pressed={track.liked} aria-label={track.liked ? t('Убрать из избранного', 'Remove from Liked Songs')
                  : t('Добавить в избранное', 'Save to Liked Songs')}
                onClick={() => void favorite(track)}><MusicIcon name="heart" filled={track.liked}/></Button>
                <Button className="track-menu-button" aria-label={t('Действия с треком', 'Track actions')} aria-haspopup="menu"
                   onClick={(event: MouseEvent<HTMLButtonElement>) => showTrackMenu(event, track, tracks, view)}>
                   <MusicIcon name="menu"/></Button></td>
            </tr>)}</tbody></table>}
          {busy ? <p className="list-status" role="status">{t('Загрузка…', 'Loading…')}</p>
            : !tracks.length && !albums.length && !foundArtists.length && view.kind !== 'home' && view.kind !== 'albums'
              && view.kind !== 'settings' && !listError
              ? <p className="list-status">{t('Ничего не найдено.', 'No items found.')}</p> : null}
          {listError && <p className="list-status" role="alert">{listError} <Button className="icon-label" disabled={busy}
            onClick={() => void load(view, next ?? 0)}><MusicIcon name="refresh"/>{t('Повторить', 'Retry')}</Button></p>}
          {next !== undefined && <div className="load-boundary" ref={loadBoundary} aria-hidden="true"/>}
        </section>
      </div>
      {showQueue && <aside id="music-queue" className="now-playing" aria-label={t('Сейчас играет', 'Now playing')}>
        <h2>{t('Сейчас играет', 'Now Playing')}
          <Button className="icon-only queue-close" aria-label={t('Закрыть очередь', 'Close queue')}
            title={t('Закрыть очередь', 'Close queue')} onClick={() => setShowQueue(false)}><MusicIcon name="cancel"/></Button>
        </h2>
        <Cover src={selected?.cover ?? selected?.album?.cover}/>
        <div><h3>{selected?.title ?? t('Трек не выбран', 'No track selected')}</h3>
          {selected?.artist && <p>{selected.artist}</p>}</div>
        {selected?.album && <Button className="view-album" onClick={() => navigate({ kind: 'album', item: selected.album! })}>
          <MusicIcon name="library"/>{t('Открыть альбом', 'View album')}</Button>}
        {currentIndex >= 0 && currentIndex + 1 < queue.length && <div className="up-next">
          <h2>{t('Далее в очереди', 'Up next')}</h2>
          <ol>{queue.slice(currentIndex + 1, currentIndex + 4).map((track, index) => <li key={track.id + ':' + index}>
            <Button className="nav-item" disabled={opening} title={track.title}
               onContextMenu={(event: MouseEvent<HTMLButtonElement>) => showTrackMenu(event, track, queue, queueView.current)}
              onClick={() => void play(track, queue, queueView.current, activeWave.current)}>
              <MusicIcon name="play"/>{track.title}</Button>
          </li>)}</ol>
        </div>}
      </aside>}
    </div>
    {expanded && selected && <section className="expanded-player" aria-label={t('Развёрнутый плеер', 'Expanded player')}
      onKeyDown={event => { if (event.key === 'Escape') closeExpanded(); }}>
      <Button className="icon-only collapse-player" autoFocus aria-label={expandLabel} title={expandLabel}
        onClick={closeExpanded}><MusicIcon name="cancel"/></Button>
      <div className="expanded-track">
        <Cover src={selected.cover ?? selected.album?.cover}/>
        <h1>{selected.title}</h1>
        <div className="player-artists">{artistLinks(selected)}</div>
        {selected.album && <Button className="artist-link" onClick={() => navigate({ kind: 'album', item: selected.album! })}>
          {selected.album.title}</Button>}
      </div>
    </section>}
    <div className="player">
      {[firstDeck, secondDeck].map((deck, index) => <audio key={index} ref={deck} preload="auto" crossOrigin="anonymous"
        data-active={deck.current === player.current}
        onPlay={event => { if (event.currentTarget === player.current) setPlaying(true); }}
        onPause={event => { if (event.currentTarget === player.current) setPlaying(false); }}
        onTimeUpdate={event => { if (event.currentTarget === player.current) setPosition(event.currentTarget.currentTime); }}
        onDurationChange={event => {
          if (event.currentTarget === player.current && Number.isFinite(event.currentTarget.duration)) {
            setDuration(event.currentTarget.duration);
          }
        }}
        onEnded={event => { if (event.currentTarget === player.current) { setPlaying(false); shift(1, true); } }}/>)}
      <div className="playing-track">
        <Button ref={expandButton} className="cover-button" aria-label={expandLabel} title={expandLabel}
          aria-expanded={expanded} disabled={!selected} onClick={() => expanded ? closeExpanded() : setExpanded(true)}>
          <Cover src={selected?.cover ?? selected?.album?.cover}/>
        </Button>
        <div><strong>{selected?.title ?? t('Трек не выбран', 'No track selected')}</strong>
          {selected && <div className="player-artists">{artistLinks(selected)}</div>}</div>
      </div>
      <div className="playback">
      <div className="transport-buttons">
          <Button aria-label={t('Перемешать', 'Shuffle')} title={t('Перемешать', 'Shuffle')}
            aria-pressed={shuffle} onClick={changeShuffle}><MusicIcon name="shuffle"/></Button>
          <Button disabled={!canPrevious} aria-label={t('Предыдущий трек', 'Previous track')}
            title={t('Предыдущий трек', 'Previous track')} onClick={() => shift(-1)}><MusicIcon name="previous"/></Button>
          <Button className="main-transport" disabled={unavailable} aria-label={transportLabel} title={transportLabel} onClick={() => {
            if (playing) pause();
            else resume();
          }}><MusicIcon name={playing ? 'pause' : 'play'}/></Button>
          <Button disabled={!canNext} aria-label={t('Следующий трек', 'Next track')}
            title={t('Следующий трек', 'Next track')} onClick={() => shift(1)}><MusicIcon name="next"/></Button>
          <Button aria-label={t('Режим повтора', 'Repeat mode')} aria-description={repeatLabel} title={repeatLabel}
            aria-pressed={repeat !== 'off'} onClick={() => {
              resetStandby();
              setRepeat(repeatModes[(repeatModes.indexOf(repeat) + 1) % repeatModes.length]);
            }}><MusicIcon name={repeat === 'track' ? 'repeatOne' : 'repeat'}/></Button>
          <Button className="current-track-favorite" disabled={!selected || saving !== undefined}
            aria-pressed={selected?.liked ?? false} aria-label={favoriteLabel} title={favoriteLabel}
            onClick={() => { if (selected) void favorite(selected); }}>
            <MusicIcon name="heart" filled={selected?.liked}/>
          </Button>
      </div>
      <div className="seek"><span>{labelTime(position)}</span><Range aria-label={t('Позиция', 'Seek')} min={0} max={duration || 1} step={1}
          disabled={unavailable || !player.current?.getAttribute('src')} value={Math.min(duration, position)}
          onChange={event => seek(Number(event.currentTarget.value))}/>
          <span>{labelTime(duration)}</span>
      </div>
      </div>
      <div className="device"><Button aria-pressed={muted} aria-label={muted ? t('Включить звук', 'Unmute') : t('Выключить звук', 'Mute')}
        title={muted ? t('Включить звук', 'Unmute') : t('Выключить звук', 'Mute')}
        onClick={() => setMuted(value => !value)}><MusicIcon name={muted ? 'mute' : 'volume'}/></Button>
        <Range aria-label={t('Громкость', 'Volume')} min={0} max={100} value={muted ? 0 : volume}
          onChange={event => { setMuted(false); setVolume(Number(event.currentTarget.value)); }}/>
        <Button aria-label={t('Очередь', 'Queue')} title={t('Очередь', 'Queue')} aria-expanded={showQueue}
          aria-controls={showQueue ? 'music-queue' : undefined}
          onClick={() => { setExpanded(false); setShowMobileLibrary(false); setShowQueue(value => expanded || !value); }}><MusicIcon name="queue"/></Button>
      </div>
    </div>
    <footer>
      <span role="status">{error || (opening ? t('Загрузка аудио…', 'Loading audio…')
        : wavePending ? t('Подготовка Моей волны…', 'Preparing My Wave…')
        : selected ? (activeWave.current ? `${t('Моя волна', 'My Wave')} · ${selected.title}` : selected.title) : t('Готово', 'Ready'))}</span>
      {error && <Button className="icon-label" onClick={reconnect}>
        <MusicIcon name="refresh"/>{t('Проверить подключение', 'Check connection')}</Button>}
    </footer>
    {trackMenu && <div className="track-menu" ref={menu}>
      <List role="menu" aria-label={t('Действия с треком', 'Track actions')}>
        <List.Item aria-disabled={!trackMenu.track.available || opening}
          onClick={() => { if (trackMenu.track.available && !opening) menuAction(() => void play(trackMenu.track, trackMenu.tracks, trackMenu.source)); }}>
          <MusicIcon name="play"/>{t('Воспроизвести', 'Play')}</List.Item>
        <List.Item aria-disabled={!trackMenu.track.available}
          onClick={() => { if (trackMenu.track.available) menuAction(() => void downloadTrack(trackMenu.track)); }}>
          <MusicIcon name="download"/>{t('Скачать трек', 'Download track')}</List.Item>
        <List.Item aria-disabled={!trackMenu.track.available || opening || wavePending}
          onClick={() => { if (trackMenu.track.available && !opening && !wavePending) menuAction(() => void loadWave(trackMenu.track)); }}>
          <MusicIcon name="wave"/>{t('Моя волна по треку', 'Start My Wave from track')}</List.Item>
        {trackMenu.track.album && <List.Item role="menuitem" onClick={() =>
          menuAction(() => navigate({ kind: 'album', item: trackMenu.track.album! }))}>
          <MusicIcon name="album"/>{t('Перейти к альбому', 'Go to album')}</List.Item>}
        {trackMenu.track.artists?.map(artist => <List.Item role="menuitem" key={artist.id}
          onClick={() => menuAction(() => navigate({ kind: 'artist', item: artist }))}>
          <MusicIcon name="library"/>{t('К исполнителю', 'Go to artist')} · {artist.title}</List.Item>)}
        <List.Item aria-disabled={saving === trackMenu.track.id}
          onClick={() => { if (saving !== trackMenu.track.id) menuAction(() => void favorite(trackMenu.track)); }}>
          <MusicIcon name="heart" filled={trackMenu.track.liked}/>
          {trackMenu.track.liked ? t('Убрать из избранного', 'Remove from Liked Songs')
            : t('Добавить в избранное', 'Save to Liked Songs')}</List.Item>
      </List>
    </div>}
  </>;
}

createRoot(document.getElementById('root')!).render(<App/>);
