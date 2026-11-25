import type { Metadata } from "next";
import { Fredoka, Nunito_Sans } from "next/font/google";

const fredoka = Fredoka({
  subsets: ["latin"],
  variable: "--font-heading",
  display: "swap",
});

const nunitoSans = Nunito_Sans({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "nomnom",
    template: "%s · nomnom",
  },
  description: "Snap your meal. Get the calories. Keep the streak.",
};

export default function RootLayout({ children }: { children: React.ReactNode })
{
  return (
    <html lang="en" className={`${fredoka.variable} ${nunitoSans.variable}`}>
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}