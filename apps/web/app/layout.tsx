import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Newsreader } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Mono — company contact intelligence",
  description:
    "Paste a job listing and a company website. Mono researches the company, finds publicly available professional contacts and ranks the people most likely to hire for the role.",
};

/**
 * The root layout holds the fonts and the stylesheet — nothing else.
 *
 * The dashboard's sidebar lives in the `(dashboard)` group layout instead,
 * so the sign-in and sign-up pages can stand on their own without it.
 *
 * Both route groups sit side by side here: `/login` and `/signup` belong to
 * `(auth)`, everything else to `(dashboard)`, and neither group changes a
 * URL.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${newsreader.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
