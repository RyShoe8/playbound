import catalogImagePaths from "./src/lib/catalogImagePaths.json";
import type { NextConfig } from "next";
import { searchAgents } from "./src/lib/crawlerAgents";
import { HTML_LIMITED_BOT_UA_RE } from "next/dist/shared/lib/router/utils/html-bots";

const isDev = process.env.NODE_ENV === "development";

/**
 * Content-Security-Policy.
 *
 * `script-src` still needs 'unsafe-inline' because Next streams hydration
 * payloads through inline <script> tags and GA4 needs an inline config block.
 * Moving to a nonce means generating one per request in middleware; until then
 * the value here is in constraining everything else — an injected tag still
 * cannot load code from an unlisted origin, post to one, reframe the page, or
 * rewrite <base>.
 */
const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  // Clickjacking protection. 'self' rather than 'none' so same-origin embeds
  // (dev tooling, previews) keep working; cross-origin framing is what matters.
  "frame-ancestors 'self'",
  "form-action 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://www.googletagmanager.com https://analytics.ahrefs.com https://www.google.com https://www.gstatic.com https://www.recaptcha.net https://cdn.cookie-script.com https://www.youtube.com https://s.ytimg.com https://player.vimeo.com`,
  "style-src 'self' 'unsafe-inline'",
  // Game art comes from many upstream CDNs; next/image remotePatterns is the
  // real allowlist for optimized images.
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://browser.nucleas.app https://www.google-analytics.com https://region1.google-analytics.com https://analytics.google.com https://analytics.ahrefs.com https://www.googletagmanager.com https://www.google.com https://www.gstatic.com https://www.recaptcha.net https://*.steamstatic.com https://steamcdn-a.akamaihd.net https://cdn.cookie-script.com https://eu.cookie-script.com https://vercel.com https://*.blob.vercel-storage.com https://*.public.blob.vercel-storage.com ws: wss: blob:",
  // reCAPTCHA's challenge plus the trailer embeds produced by
  // classifyMediaUrl() in lib/mediaEmbed.ts.
  "frame-src 'self' https://www.google.com https://www.gstatic.com https://www.recaptcha.net https://www.youtube-nocookie.com https://www.youtube.com https://player.vimeo.com",
  // Host game-view streams arrive as MediaStream blobs over WebRTC.
  "media-src 'self' https: blob: mediastream:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(self), display-capture=(self), geolocation=(), interest-cohort=(), payment=()",
  },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  // Only meaningful over HTTPS; harmless locally.
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

/**
 * Routes that compress an upload with sharp.
 *
 * Listed rather than globbed to `/*` because the libvips shared object is tens
 * of megabytes; copying it into every lambda would cost far more than the four
 * that actually decode an image.
 */
const SHARP_ROUTES = [
  "/api/auth/profile",
  "/api/admin/games/upload",
  "/api/admin/games/capture",
  "/api/admin/newsletter/media-download",
  "/api/events/upload",
];

/**
 * sharp's native library, which file tracing cannot find on its own.
 *
 * On Windows the addon and libvips ship in one package, so this never comes up
 * locally. On Linux they are split: `@img/sharp-linux-x64` holds the .node,
 * and it loads `libvips-cpp.so` from the sibling `@img/sharp-libvips-linux-x64`
 * through the binary's rpath — a link only the dynamic loader can see, not a
 * require() the tracer can follow. So the addon was bundled, the library it
 * needs was not, and every upload failed at dlopen with a missing .so.
 *
 * Pinned to linux-x64 alone. Including all of @img would drag in every other
 * platform's binaries and push the function past its size limit.
 */
const sharpTracingIncludes = Object.fromEntries(
  SHARP_ROUTES.map((route) => [
    route,
    [
      "node_modules/@img/sharp-linux-x64/**/*",
      "node_modules/@img/sharp-libvips-linux-x64/**/*",
    ],
  ])
);

const nextConfig: NextConfig = {
  // Keep Next's preview/crawler coverage and give search crawlers complete
  // metadata without requiring them to execute the hydration payload.
  htmlLimitedBots: new RegExp(
    `${HTML_LIMITED_BOT_UA_RE.source}|${searchAgents}`,
    "i"
  ),
  /*
   * Partial Prerendering. Each route prerenders a static shell and streams the
   * parts that genuinely depend on the request.
   *
   * The reason is /games/[slug] and /mods/[slug] — 630 URLs that cannot be
   * cached today because they read the session to decide whether a testing
   * game is visible. That is real per-viewer authorization rather than the
   * redundant discovery-mode filter the other routes were carrying, so it
   * cannot simply be moved to the browser.
   *
   * This is a global switch: data is dynamic by default and caching is opted
   * into with `use cache`. Existing `fetch` and `unstable_cache` caching keeps
   * working as a separate layer.
   */
  cacheComponents: true,
  // Keep a local review build separate from the normal output and limit worker memory.
  ...(process.env.PLAYBOUND_LOCAL_PREVIEW === "1" && !isDev
    ? { distDir: ".next-preview", experimental: { cpus: 2 } } : {}),

  outputFileTracingIncludes: sharpTracingIncludes,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Fifty small pictures open together in the profile picture chooser.
      { source: "/avatars/:file", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      {
        source: "/sitemap.xml",
        // The index is static text; let the edge keep it for an hour.
        headers: [{ key: "Vercel-CDN-Cache-Control", value: "public, s-maxage=3600, stale-while-revalidate=86400" }],
      },
      {
        source: "/sitemaps/:section",
        // Sections are assembled from tagged caches. Serve a stale copy while
        // the edge refreshes it so crawlers never wait on a rebuild.
        headers: [{ key: "Vercel-CDN-Cache-Control", value: "public, s-maxage=300, stale-while-revalidate=3600" }],
      },
      // The launcher reads these cross-origin from a desktop app.
      {
        source: "/api/launcher/:path*",
        headers: [{ key: "Access-Control-Allow-Origin", value: "*" }],
      },
      {
        source: "/api/telemetry",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "POST, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type, Accept" },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.public.blob.vercel-storage.com" },
      { protocol: "https", hostname: "cdn.cloudflare.steamstatic.com" },
      { protocol: "https", hostname: "shared.akamai.steamstatic.com" },
      { protocol: "https", hostname: "steamcdn-a.akamaihd.net" },
      { protocol: "https", hostname: "opengraph.githubassets.com" },
      ...catalogImagePaths.map(rule => ({ protocol: "https" as const, ...rule })),
      { protocol: "https", hostname: "avatars.githubusercontent.com" },
      { protocol: "https", hostname: "repository-images.githubusercontent.com" },
      { protocol: "https", hostname: "cdn.microlink.io" },
      /*
       * Free-game offer imagery from store CDNs.
       *
       * One entry per host a provider in lib/freeOffers/providers can emit.
       * Missing a host is not a degraded image — next/image refuses the request
       * outright with 400 INVALID_IMAGE_OPTIMIZE_REQUEST, so the card renders
       * its gradient placeholder and the offer looks broken.
       *
       * That is exactly what happened to Prime Gaming and Alienware Arena: both
       * providers were added with working `coverImage` values (16/16 and 15/15
       * of live offers), stored fine, and then failed at the optimizer because
       * their hosts were never allowlisted here. FreeGameCard only sets
       * `unoptimized` for URLs with no image extension, and both of these have
       * one — Alienware's query string is still matched by the `(\?|$)` branch —
       * so neither could bypass the optimizer either.
       *
       * lib/freeOffers/providerImageHosts.test.ts asserts this list covers
       * every provider host, so adding a sixth store fails a test rather than
       * silently shipping blank cards.
       */
      { protocol: "https", hostname: "cdn1.epicgames.com" },
      { protocol: "https", hostname: "cdn2.unrealengine.com" },
      { protocol: "https", hostname: "**.unrealengine.com" },
      { protocol: "https", hostname: "images.gog-statics.com" },
      // Prime Gaming: Amazon's media CDN, e.g. /images/I/<id>._FMwebp_.jpg
      { protocol: "https", hostname: "m.media-amazon.com" },
      // Alienware Arena: /media/<hash>.jpg?fit=crop&width=…&quality=…
      { protocol: "https", hostname: "media.alienwarearena.com" },
      /*
       * Store discount and aggregator deal imagery (Steam, GamersGate, CheapShark, GreenManGaming, Ubisoft).
       */
      { protocol: "https", hostname: "**.steamstatic.com" },
      { protocol: "https", hostname: "shared.fastly.steamstatic.com" },
      { protocol: "https", hostname: "sttc.gamersgate.com" },
      { protocol: "https", hostname: "images.greenmangaming.com" },
      { protocol: "https", hostname: "store.ubisoft.com" },
      { protocol: "https", hostname: "**.ubisoft.com" },
      { protocol: "https", hostname: "**.cheapshark.com" },
      { protocol: "https", hostname: "images.2game.com" },
      { protocol: "https", hostname: "**.gog-statics.com" },
      { protocol: "https", hostname: "www.rallysimfans.hu" },
      { protocol: "https", hostname: "mechlivinglegends.net" },
    ],
  },
  async rewrites() {
    return [
      // Markdown mirrors. `.md` is the extension convention
      // fetching clients look for, but Next route segments must be wholly
      // dynamic, so the real handler lives at /games/[slug]/markdown.
      { source: "/games/:slug.md", destination: "/games/:slug/markdown" },
    ];
  },
  async redirects() {
    return [
      {
        source: "/games/resident-evil-shattered",
        destination: "/games/resident-evil/editions/shattered",
        permanent: true,
      },
      // Collections and developers were previously redirect stubs pointing at
      // /discover. They are now real index pages; these catch stale inbound
      // links to the old anchor targets.
      { source: "/discover/collections", destination: "/collections", permanent: true },
      { source: "/discover/developers", destination: "/developers", permanent: true },
      // /favicon.ico is a real multi-resolution asset now. Keep the previous
      // generated-icon URLs working without redirecting that file away.
      { source: "/icon", destination: "/icon.svg", permanent: false },
      { source: "/apple-icon", destination: "/apple-icon.png", permanent: false },
      { source: "/favicon.png", destination: "/brand/playbound-arcade-avatar-1024.png", permanent: false },
      { source: "/parties", destination: "/events", permanent: true },
      // Written multiplayer directions, removed because a party handles the steps.
      { source: "/play-with-friends", destination: "/multiplayer", permanent: true },
      { source: "/play-with-friends/:slug", destination: "/games/:slug", permanent: true },
      /*
       * /download was linked from the homepage hero and never existed, so it
       * has been handed out to anyone who copied that link. The page it always
       * meant is /launcher.
       */
      { source: "/download", destination: "/launcher", permanent: true },
      { source: "/downloads", destination: "/launcher", permanent: true },
      { source: "/report-bug", destination: "/feedback", permanent: true },
      // Admin consolidation: old stub routes now redirect here instead of
      // through pages that only called redirect().
      { source: "/admin/mods", destination: "/admin/games/mods", permanent: false },
      { source: "/admin/game-servers", destination: "/admin/connect/game-servers", permanent: false },
      { source: "/admin/connect", destination: "/admin/connect/parties", permanent: false },
      { source: "/admin/connect/autonomous", destination: "/admin/events", permanent: false },
      { source: "/admin/connect/automated-events", destination: "/admin/events", permanent: false },
      { source: "/admin/ecommerce/free-offers", destination: "/admin/free-offers", permanent: false },
      { source: "/admin/mixtape", destination: "/admin/pb-games/hyperdisc/mixtapes", permanent: false },
      { source: "/admin/platform-limits", destination: "/admin/connect/parties", permanent: true },
      { source: "/admin/controls-batch-:n", destination: "/admin/games", permanent: false },
    ];
  },
};

export default nextConfig;
