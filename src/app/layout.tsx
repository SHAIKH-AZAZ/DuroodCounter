import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";

import { AppProviders } from "@/components/app-providers";
import { PwaRegistration } from "@/components/pwa-registration";

import "./globals.css";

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
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f4ec" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1026" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = (await headers()).get("x-app-locale") ?? "en";
  const direction = locale === "ar" || locale === "ur" ? "rtl" : "ltr";

  return (
    <html lang={locale} dir={direction} suppressHydrationWarning>
      <body>
        <AppProviders>
          {children}
          <PwaRegistration />
        </AppProviders>
      </body>
    </html>
  );
}
