import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import SiteNav from "@/components/SiteNav";
import { SITE_URL } from "@/lib/seo";
import "./globals.css";

// Self-hosted by next/font: no request to Google from the visitor, no layout shift while fonts load.
const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  alternates: { canonical: "/" },
  applicationName: "HackHunt",
  keywords: ["hackathon", "hackathons in India", "online hackathon", "student hackathon", "Devfolio", "Unstop", "Devpost", "MLH", "company hackathon", "PPI"],
  title: {
    default: "HackHunt: every open hackathon for Indian students, in one list",
    template: "%s · HackHunt",
  },
  description:
    "Online and in-person hackathons from Devpost, MLH, Devfolio, Unstop, HackerEarth and Hack2skill, sorted by deadline, with prizes in rupees and a tracker for your applications.",
  openGraph: {
    title: "HackHunt: every hackathon you can still get into",
    description: "One list from Devpost, MLH, Devfolio, Unstop, HackerEarth, Hack2skill and company sites, sorted by deadline. Track your applications from saved to submitted.",
    type: "website",
    url: "/",
    siteName: "HackHunt",
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: "HackHunt: every hackathon you can still get into",
    description: "One list of open hackathons for Indian students, sorted by deadline, with a tracker for your applications.",
  },
};

export const viewport: Viewport = { themeColor: "#0f0f0f", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable}`}>
      <head>
        <link
          rel="icon"
          href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='%230f0f0f'/><path d='M9 8v16M23 8v16M9 16h14' stroke='%23dafa9c' stroke-width='3.5' stroke-linecap='round'/></svg>"
        />
      </head>
      <body>
        <a className="skip" href="#main">
          Skip to the list
        </a>
        <SiteNav />
        {children}
      </body>
    </html>
  );
}
