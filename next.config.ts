import type { NextConfig } from "next";

const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

/**
 * script-src has to allow inline scripts, and that is not a shortcut.
 *
 * The App Router streams its payload to the browser inside inline
 * <script>self.__next_f.push(...)</script> tags. A hash-only policy blocks
 * every one of them, React never receives its data, and the page hangs on
 * "Loading…" — which is exactly what happened on the first deploy.
 *
 * The alternative is a per-request nonce set from middleware. That works, but
 * it forces every page to render dynamically and puts a Next 16 edge function
 * in the request path on Netlify. Not worth it here.
 *
 * Note that a hash cannot be kept alongside 'unsafe-inline' as a fallback:
 * when any hash or nonce is present, browsers ignore 'unsafe-inline' entirely.
 *
 * What this costs: script-src no longer blocks an injected script. What it
 * still buys, and what matters more for this app, is connect-src — even if a
 * script did run, it could not send anything anywhere except Supabase. React
 * escapes all rendered content, and the only inline script this app writes
 * itself is the static theme setter.
 */
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  // Tailwind injects style tags at runtime.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // Supabase over HTTPS and WSS — the socket is what powers realtime.
  // Nothing else: this is the directive that stops data being exfiltrated.
  `connect-src 'self' ${supabase} ${supabase.replace(/^https:/, "wss:")}`.trim(),
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  // The service worker may only come from this origin.
  "worker-src 'self'",
].join("; ");

/* The service worker is built separately by `serwist build` (see
   serwist.config.js) rather than by a bundler plugin, because Next 16 uses
   Turbopack and the classic plugin only hooks into webpack. */

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          // Belt and braces with frame-ancestors above, for older browsers.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
