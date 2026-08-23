import type { Metadata, Viewport } from "next";
import "./globals.css";
import { baseUrl } from "@/lib/site";
import { Providers } from "./Providers";

export const metadata: Metadata = {
  // Link previews need an absolute URL, and the only place that knows the host
  // is lib/site.ts. Without this the card points at localhost in production.
  metadataBase: new URL(baseUrl()),
  title: "nomnom",
  description: "A calorie tracker you log by sending a photo to Claude.",
  // Opens from the home screen without browser chrome, like an app.
  appleWebApp: { capable: true, title: "nomnom", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FDF7F2" },
    { media: "(prefers-color-scheme: dark)", color: "#201A17" },
  ],
  width: "device-width",
  initialScale: 1,
  // Never lock zoom; some people need it and the layout survives it.
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode })
{
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Gabarito:wght@500;600;700&family=Hanken+Grotesk:wght@400;500;600&display=swap"
        />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
