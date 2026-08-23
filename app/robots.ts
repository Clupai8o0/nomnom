/**
 * The landing page is the only public thing here. Everything else is one
 * person's food log behind a password, and a crawler that indexes /login has
 * only wasted its time and mine.
 */

import type { MetadataRoute } from "next";
import { baseUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots
{
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/today", "/review", "/scan", "/settings", "/login", "/consent", "/api/"],
    },
    host: baseUrl(),
  };
}
