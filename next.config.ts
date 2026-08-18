import { createHash } from "node:crypto";
import type { NextConfig } from "next";

import { THEME_INIT } from "./lib/theme-script";

/**
 * The theme script is inline, so a strict CSP would block it. Hashing it is
 * the correct fix — allowing 'unsafe-inline' instead would let any injected
 * script run and throw away most of what the policy is for.
 *
 * The hash is computed from the same constant the layout renders, so the two
 * cannot drift apart.
 */
const themeHash = `'sha256-${createHash("sha256").update(THEME_INIT).digest("base64")}'`;

const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

const csp = [
  "default-src 'self'",
  // 'unsafe-eval' is only in dev, where Turbopack's HMR needs it.
  `script-src 'self' ${themeHash}${process.env.NODE_ENV === "development" ? " 'unsafe-eval' 'unsafe-inline'" : ""}`,
  // Tailwind injects style tags at runtime, so inline styles have to be allowed.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // Supabase over both HTTPS and WSS — the socket is what powers realtime.
  `connect-src 'self' ${supabase} ${supabase.replace(/^https:/, "wss:")}`.trim(),
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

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
