import type { MetadataRoute } from "next";

/** The landing and privacy pages are public; everything behind sign-in is not for search engines. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/", "/privacy"], disallow: ["/home", "/g/", "/api/"] },
    sitemap: "https://attenly.netlify.app/sitemap.xml",
  };
}
