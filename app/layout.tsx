import { SerwistProvider } from "@serwist/next/react";
import type { Metadata } from "next";

import { OfflineBanner } from "@/components/OfflineBanner";
import { THEME_INIT } from "@/lib/theme-script";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Roll Call",
    template: "%s · Roll Call",
  },
  description: "Track your class attendance together — mark it, fix it, and see where your percentage stands",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "Roll Call",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-192.png",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover" as const,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f4fa" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1120" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    /**
     * suppressHydrationWarning is needed on BOTH elements, and only reaches one
     * level down — which is why setting it on <html> does not cover <body>.
     *
     *   <html>  the theme script above sets data-theme before React loads
     *   <body>  browser extensions inject their own attributes here
     *           (ColorZilla's cz-shortcut-listen, Grammarly's data-gr-*, …)
     *
     * Both are attribute-only differences that React would otherwise report as
     * a mismatch on every page load. Nothing inside the tree is suppressed.
     */
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body className="min-h-full" suppressHydrationWarning>
        {/* Registers /sw.js, built by `serwist build` after next build — see
            serwist.config.js for why it is a separate step.

            type must be "classic": the CLI emits a bundled classic script,
            while SerwistProvider defaults to "module". Registering a classic
            worker as a module fails, and a failed registration means
            navigator.serviceWorker.ready never settles — which is how the
            reminder button ended up stuck on its loading state forever. */}
        <SerwistProvider swUrl="/sw.js" options={{ type: "classic" }}>
          {children}
          <OfflineBanner />
        </SerwistProvider>
      </body>
    </html>
  );
}
