import { defineConfig } from 'vite';

export default defineConfig({
  root: 'player',
  base: './',
  build: { outDir: '../build/player', emptyOutDir: true },
});
