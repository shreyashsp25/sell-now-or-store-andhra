/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// base "./" lets the same build run on GitHub Pages (a sub-folder) and inside the Android app
export default defineConfig({
  base: "./",
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      includeAssets: ["icon.svg", "icon-192.png", "icon-512.png"],
      manifest: {
        name: "Mandi Desk AP - Sell Now or Store?",
        short_name: "Mandi Desk",
        description: "Price forecasts and sell-or-store advice for Andhra Pradesh farmers",
        theme_color: "#1F4D36",
        background_color: "#F6F1E4",
        display: "standalone",
        start_url: "./",
        scope: "./",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        navigateFallback: "index.html",
        importScripts: ["push-sw.js"],          // background price alerts (Web Push)
        runtimeCaching: [
          // a function (not a RegExp) so the rule also covers the newer data copy on GitHub Pages (another origin):
          // Workbox applies a RegExp to other origins only when it matches from the start of the URL
          { urlPattern: ({ url }) => /\/data\/.*\.json$/.test(url.pathname), handler: "NetworkFirst",
            options: { cacheName: "model-data", networkTimeoutSeconds: 8, expiration: { maxEntries: 40 } } },
        ],
      },
    }),
  ],
  build: { target: "es2020", chunkSizeWarningLimit: 900 },
  test: { environment: "node" },
});
