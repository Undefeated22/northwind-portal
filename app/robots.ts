import type { MetadataRoute } from "next";
import { SITE } from "@/config/site";

/**
 * The marketing site is indexed; the portal and the back office are not.
 *
 * `/app` and `/admin` also carry `robots: { index: false }` in their own layout
 * metadata, and `/admin` 404s for anyone who is not staff — this file is the
 * outermost of three independent layers, not the only one.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/app", "/app/", "/admin", "/admin/", "/api/", "/sign-in", "/register"],
      },
    ],
    sitemap: `${SITE.url}/sitemap.xml`,
    host: SITE.url,
  };
}
