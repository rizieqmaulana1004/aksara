// Robots rules: public catalogue, novel pages, free chapters, and
// legal docs are crawlable. Account/studio/admin surfaces and auth
// pages are not — they hold per-user data and locked content, and
// crawling them wastes budget at best. Chapter URLs stay allowed:
// free chapters are a discovery surface, and locked ones render
// metadata + paywall only (content never reaches anonymous HTML).

import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/novel/", "/legal/", "/marketplace", "/panduan"],
        disallow: [
          "/admin",
          "/studio",
          "/library",
          "/contracts",
          "/pengaturan",
          "/login",
          "/register",
          "/forgot-password",
          "/reset-password",
          "/verify-email",
          "/marketplace/new",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
