/**
 * Installable, because the whole point is that this lives on a home screen
 * next to Claude. `display: standalone` so it opens without browser chrome.
 */

import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest
{
  return {
    name: "nomnom",
    short_name: "nomnom",
    description: "Your food log. You log it by sending Claude a photo.",
    start_url: "/today",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FAFBF3",
    theme_color: "#FAFBF3",
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png" },
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
