import type { Metadata } from "next";

import { THEME_INIT } from "@/lib/theme-script";
import "./globals.css";

export const metadata: Metadata = {
  title: "12th C Attendance",
  description: "Shared attendance tracker for class 12th C",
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
        {children}
      </body>
    </html>
  );
}
