import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One id per build. The app compares it with version.json to offer updates.
const BUILD = String(Date.now());
const versionFile = () => ({
  name: 'flowbudget-version',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD }) });
  },
});

// base: './' keeps every path relative, so the app works on
// https://<user>.github.io/<repo>/ and from the iPhone Home Screen.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile(), versionFile()],
  define: { __APP_BUILD__: JSON.stringify(BUILD) },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
  },
});
