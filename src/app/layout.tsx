import type { Metadata, Viewport } from "next";
import {
  Manrope,
  Noto_Naskh_Arabic,
  Noto_Nastaliq_Urdu,
  Space_Mono,
} from "next/font/google";
import { headers } from "next/headers";
import type { ReactNode } from "react";

import { AppProviders } from "@/components/app-providers";
import { PwaRegistration } from "@/components/pwa-registration";
import { SurfaceScript } from "@/components/surface-toggle";

import "./globals.css";

/* Self-hosted so the strict `font-src 'self'` CSP keeps holding and no request
   ever leaves the user's browser for a third-party font CDN. */
const manrope = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-manrope",
  display: "swap",
});

const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-space-mono",
  display: "swap",
});

const naskh = Noto_Naskh_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-naskh",
  display: "swap",
});

const nastaliq = Noto_Nastaliq_Urdu({
  subsets: ["arabic"],
  weight: ["400", "600"],
  variable: "--font-nastaliq",
  display: "swap",
});

const fontVariables = [
  manrope.variable,
  spaceMono.variable,
  naskh.variable,
  nastaliq.variable,
].join(" ");

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL ?? "https://globaldurood.example",
  ),
  title: {
    default: "Global Durood Network",
    template: "%s · Global Durood",
  },
  description:
    "A multilingual, privacy-conscious global network for reading and counting Durood.",
  applicationName: "Global Durood",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
  openGraph: {
    title: "Global Durood Network",
    description:
      "One recitation, joined by hearts everywhere.",
    type: "website",
  },
};

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#0f2f2d",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = (await headers()).get("x-app-locale") ?? "en";
  const direction = locale === "ar" || locale === "ur" ? "rtl" : "ltr";

  return (
    <html
      className={fontVariables}
      lang={locale}
      dir={direction}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <SurfaceScript />
      </head>
      <body>
        <AppProviders>
          {children}
          <PwaRegistration />
        </AppProviders>
      </body>
    </html>
  );
}
