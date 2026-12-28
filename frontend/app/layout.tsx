import type { Metadata } from "next";
import { IBM_Plex_Mono, Manrope, Space_Grotesk } from "next/font/google";
import { Suspense } from "react";

import Sidebar from "@/components/shell/Sidebar";
import TopBar from "@/components/shell/TopBar";

import "./globals.css";

const manrope = Manrope({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-manrope",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-space-grotesk",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-mono",
  preload: false,
});

export const metadata: Metadata = {
  title: "Trade Copilot",
  description: "AI-powered trading research and market-analysis assistant",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${manrope.variable} ${spaceGrotesk.variable} ${ibmPlexMono.variable}`}
    >
      {/*
        h-dvh, not h-screen: on mobile Safari h-screen includes the area behind
        the browser chrome, which would push the composer off screen.
      */}
      <body className="flex h-dvh flex-col overflow-hidden">
        {/* TopBar reads useSearchParams, which Next requires a boundary for. */}
        <Suspense fallback={<TopBarFallback />}>
          <TopBar />
        </Suspense>

        <div className="flex min-h-0 flex-1">
          <Sidebar />
          <main className="min-h-0 min-w-0 flex-1">{children}</main>
        </div>
      </body>
    </html>
  );
}

/** Same height as the real bar so the layout does not jump on hydration. */
function TopBarFallback() {
  return (
    <div className="app-header">
      <span className="brand">
        <span>
          <span className="brand-name">TRADE COPILOT</span>
          <span className="brand-subtitle">Market intelligence</span>
        </span>
      </span>
    </div>
  );
}
