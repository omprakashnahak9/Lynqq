import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';

// vite-plugin-pwa is optional so the dev server can boot in sandboxes that
// have not installed devDependencies (it is only needed for PWA builds).
let VitePWA: any = null;
try {
  VitePWA = (await import('vite-plugin-pwa')).VitePWA;
} catch {
  VitePWA = null;
}

export default defineConfig(async ({ mode }) => {
  const envVars = loadEnv(mode, __dirname, '');
  const plugins: any[] = [react(), tailwindcss()];

  if (VitePWA) {
    plugins.push(
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        },
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
        manifest: {
          id: '/',
          name: 'LYNQQ — Expert Mentorship Network',
          short_name: 'LYNQQ',
          description: 'Connect with verified professionals, founders, advisors, and industry experts for insights, messaging, and 1-on-1 consultations.',
          theme_color: '#8ec0ff',
          background_color: '#030408',
          display: 'standalone',
          start_url: '/?source=pwa',
          scope: '/',
          icons: [
            { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // Take over immediately on deploy instead of parking in "waiting"
          // while the old precached bundle keeps serving (stale-login bugs).
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: { cacheName: 'google-fonts-cache', expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [0, 200] } },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: { cacheName: 'gstatic-fonts-cache', expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [0, 200] } },
            },
          ],
        },
        devOptions: { enabled: true, type: 'module' },
      })
    );
  }

  plugins.push({
    name: 'copy-unbundled-src-assets',
    apply: 'build',
    closeBundle(error?: Error): void {
      if (error) return;
      const distDir = path.resolve(__dirname, 'dist');
      const srcAssets = path.resolve(__dirname, 'src/assets');
      const distAssets = path.resolve(distDir, 'src/assets');
      if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
        fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
      }
    },
  });

  return {
    publicDir: path.resolve(__dirname, 'public'),
    build: { outDir: path.resolve(__dirname, 'dist'), emptyOutDir: true },
    plugins,
    resolve: { alias: { '@': path.resolve(__dirname) } },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      forwardConsole: process.env.DISABLE_HMR !== 'true',
      proxy: {
        '/api': {
          target: envVars.VITE_API_PROXY_TARGET || `http://localhost:${envVars.VITE_BACKEND_PORT || '4000'}`,
          changeOrigin: false,
          xfwd: true,
        },
        '/socket.io': {
          target: envVars.VITE_API_PROXY_TARGET || `http://localhost:${envVars.VITE_BACKEND_PORT || '4000'}`,
          changeOrigin: false,
          xfwd: true,
          ws: true,
        },
      },
    },
  };
});