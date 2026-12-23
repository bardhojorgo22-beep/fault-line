import { defineConfig } from 'vite';

// The site imports the engine (app/src/engine) and the scan library (scan/) from the repository, one level up.
export default defineConfig({
  server: { fs: { allow: ['..'] } },
  // assetsInlineLimit 0: Vite would otherwise inline small font subsets as data: URLs, which the site's
  // Content-Security-Policy (default-src 'self') blocks.
  build: {
    outDir: 'dist', sourcemap: false, target: 'es2022', assetsInlineLimit: 0,
    rollupOptions: { input: { main: 'index.html', agent: 'agent.html' } }, // two pages: the map and the agent
  },
});
