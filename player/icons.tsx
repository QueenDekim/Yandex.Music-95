const outlines = {
  home: 'M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10',
  library: 'M4 5v14m4-14v14m4-14v14m4-13 4 12',
  heart: 'M12 20 4.9 13A4.6 4.6 0 0 1 11.4 6.5l.6.7.6-.7a4.6 4.6 0 0 1 6.5 6.5L12 20Z',
  trends: 'm3 17 6-6 4 4 7-8m-5 0h5v5',
  books: 'M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14',
  kids: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z',
  podcasts: 'M6 17a8 8 0 1 1 12 0M9 14a4 4 0 1 1 6 0m-3 1v5',
  playlist: 'M3 6h13M3 10h13M3 14h7m8 3V9l3 2m-3 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  exit: 'M11 4H5v16h6m-2-8h12m-4-4 4 4-4 4',
  back: 'm11 5-7 7 7 7m-7-7h16',
  search: 'm21 21-5-5m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  queue: 'M3 6h18M3 11h18M3 16h9m4-2 5 3.5-5 3.5Z',
  album: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-6 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  cancel: 'm6 6 12 12M18 6 6 18',
  key: 'M13 14a5 5 0 1 1 5 0v6h-3v-2h-2v-4Z',
  link: 'M13 5h6v6m0-6-9 9m0-8H5v13h13v-5',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  check: 'm5 12 4 4 10-10',
  more: 'M5 9h14m-7-5v10m-5 2 5 5 5-5',
  refresh: 'M20 11a8 8 0 1 0-2 6m2-6V5m0 6h-6',
  volume: 'M4 10h4l5-4v12l-5-4H4v-4Zm12-1a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10',
  mute: 'M4 10h4l5-4v12l-5-4H4v-4Zm12-1 5 6m0-6-5 6',
  wave: 'M2 12h3l3-7 4 14 4-14 3 7h3',
  menu: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
  chevronRight: 'm9 5 7 7-7 7',
  settings: 'M4 5h16M4 12h16M4 19h16M8 3v4m8 3v4m-5 3v4',
  shuffle: 'M3 6h3c4 0 7 12 11 12h4m-3-3 3 3-3 3M3 18h3c1.5 0 3-2 4.5-4.5M14 8.5C15 7 16 6 17 6h4m-3-3 3 3-3 3',
} as const;

const controls = {
  play: 'M7 4v16l13-8z',
  pause: 'M6 4h4v16H6zm8 0h4v16h-4z',
  previous: 'M4 5h3v14H4zm16 0L8 12l12 7z',
  next: 'M17 5h3v14h-3zM4 5l12 7-12 7z',
  repeat: 'M15 2l6 5-6 5V8H8a4 4 0 0 0-4 4H2a6 6 0 0 1 6-6h7zm-6 10v4h7a4 4 0 0 0 4-4h2a6 6 0 0 1-6 6H9v4l-6-5z',
  repeatOne: 'M15 2l6 5-6 4V8H8a4 4 0 0 0-4 4H2a6 6 0 0 1 6-6h7zm-6 11v3h7a4 4 0 0 0 4-4h2a6 6 0 0 1-6 6H9v4l-6-5zm2-2 2-1h1v5h-2v-3h-1z',
} as const;

export type IconName = keyof typeof outlines | keyof typeof controls;

export function MusicIcon({ name, filled = false }: { name: IconName; filled?: boolean }) {
  return <svg className="music-icon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    {name in controls
      ? <path d={controls[name as keyof typeof controls]} fill="currentColor"/>
      : <path d={outlines[name as keyof typeof outlines]} fill={filled ? 'currentColor' : 'none'}
          stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>}
  </svg>;
}
