import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// BASE=/DooahApp/ for GitHub Pages; default "/" for Firebase Hosting
const base = process.env.BASE || '/';

/** perf: preload the Arabic UI font (hashed name only known after bundling) so the first paint already uses it —
 *  no fallback-font flash + re-layout on first launch. Later launches get it from the service-worker cache. */
const preloadUiFont = (): Plugin => ({
  name: 'preload-ui-font',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(_html, ctx) {
      const f = Object.keys(ctx.bundle ?? {}).find((k) => /vazirmatn-arabic-wght-normal-.*\.woff2$/.test(k));
      return f ? [{ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: base + f, crossorigin: '' }, injectTo: 'head' }] : [];
    },
  },
});

/** Build id shown under «حسابي» so you can tell which version a phone is running: YYMMDD.HHMM (local time of the build). */
const d = new Date();
const two = (n: number) => String(n).padStart(2, '0');
const BUILD = `${String(d.getFullYear()).slice(2)}${two(d.getMonth() + 1)}${two(d.getDate())}.${two(d.getHours())}${two(d.getMinutes())}`;

export default defineConfig({
  base,
  define: { __BUILD__: JSON.stringify(BUILD) },
  plugins: [
    react(),
    preloadUiFont(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png', 'icons/*.jpg', 'art/*.svg', 'art/*.webp', 'sheikhs/*.jpg'],
      manifest: {
        name: 'جمعية الدعاة — المحاضرات',
        short_name: 'الدعاة',
        description: 'منصة محاضرات جمعية الدعاة الخيرية: استماع، تفريغ، محاور، وخرائط ذهنية.',
        lang: 'ar',
        dir: 'rtl',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F3F6FD',
        theme_color: '#F3F6FD',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,webp,woff2}'],
        globIgnores: ['sw-audio.js', 'media/**', 'og.jpg'], // og.jpg = link-preview cover, only fetched by chat apps
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/__/],
        // offline playback of downloaded lectures (only those) — see public/sw-audio.js
        importScripts: ['sw-audio.js'],
        runtimeCaching: [
          {
            // prayer times: network first, fall back to cache when offline
            urlPattern: /^https:\/\/api\.aladhan\.com\//,
            handler: 'NetworkFirst',
            options: { cacheName: 'prayer', expiration: { maxEntries: 20, maxAgeSeconds: 7 * 86400 } },
          },
          {
            urlPattern: /^https:\/\/lh3\.googleusercontent\.com\//,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'avatars', expiration: { maxEntries: 50 } },
          },
        ],
      },
    }),
  ],
  build: {
    target: 'es2022',
  },
});
