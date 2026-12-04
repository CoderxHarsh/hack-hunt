import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HackHunt — every open hackathon in one list",
  description:
    "Online and in-person hackathons from Devpost, MLH, Devfolio, Unstop and HackerEarth, with deadlines, prizes and filters. Find one and apply.",
  openGraph: {
    title: "HackHunt",
    description: "Every open hackathon in one list, sorted by deadline.",
    type: "website",
  },
};

export const viewport: Viewport = { themeColor: "#EDF0F5" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=Instrument+Sans:wght@400;500;600&display=swap"
        />
        <link
          rel="icon"
          href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='%232443E8'/><path d='M9 8v16M23 8v16M9 16h14' stroke='white' stroke-width='3.5' stroke-linecap='round'/></svg>"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
