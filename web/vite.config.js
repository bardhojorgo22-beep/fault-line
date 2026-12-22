import { defineConfig } from 'vite';

// The site imports the engine (app/src/engine) and the scan library (scan/) from the repository, one level up.
export default defineConfig({
  server: { fs: { allow: ['..'] } },
  build: { outDir: 'dist', sourcemap: false, target: 'es2022' },
});
