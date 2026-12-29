import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";
import { DATA_CACHE } from "./src/data/envelopeCache.ts";

export default defineConfig({
  // Relativ, damit die App unter jedem Repo-Namen auf GitHub Pages läuft.
  base: "./",
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      // Eigene Datei statt Inline-Skript, sonst blockt die Content-Security-Policy.
      injectRegister: "script-defer",
      includeAssets: ["icons/apple-touch-icon.png", "icons/favicon-48.png"],
      manifest: {
        id: "./",
        name: "Jakis Stock Tracker",
        short_name: "Jaki Stocks",
        description: "Nachrichten vom Aktienmarkt, eine Aktie des Tages und dein Depot im Überblick.",
        lang: "de-AT",
        dir: "ltr",
        start_url: "./",
        scope: "./",
        display: "standalone",
        orientation: "portrait",
        background_color: "#f1f4f4",
        theme_color: "#f1f4f4",
        categories: ["finance", "news"],
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          {
            src: "icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,woff2}"],
        globIgnores: ["data/**"],
        cleanupOutdatedCaches: true,
        // Mit eigener Registrierung setzt das Plugin beides nicht selbst. Ohne skipWaiting
        // bliebe nach einem Update die alte App stehen, bis alle Fenster zu sind.
        skipWaiting: true,
        clientsClaim: true,
        navigateFallbackDenylist: [/\/data\//, /\/lizenzen\.txt$/],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.includes("/data/"),
            handler: "NetworkFirst",
            // Ohne Zeitlimit: Den gespeicherten Bericht zeigt die App selbst sofort an und
            // tauscht ihn aus, sobald der neue da ist, egal wie langsam das Netz ist.
            options: {
              cacheName: DATA_CACHE,
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 4 },
              plugins: [
                {
                  // Alles außer einer lesbaren 200-Antwort zählt wie kein Netz, dann
                  // antwortet der Speicher. Die Funktionen landen als Text im Service
                  // Worker und dürfen nichts von außen verwenden.
                  fetchDidSucceed: async ({ response, state }) => {
                    if (state) state.status = response.status;
                    if (response.status !== 200) throw new Error("Status " + response.status);
                    await response.clone().json();
                    return response;
                  },
                  // Nichts gespeichert: Die App soll erfahren, was der Server gesagt hat.
                  handlerDidError: async ({ state }) =>
                    state && state.status
                      ? new Response(null, { status: state.status })
                      : undefined,
                },
              ],
            },
          },
        ],
      },
    }),
  ],
  build: { target: "es2022" },
  test: { environment: "node" },
});
