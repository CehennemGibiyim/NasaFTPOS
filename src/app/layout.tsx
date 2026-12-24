import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-sans-condensed/500.css";
import "@fontsource/ibm-plex-sans-condensed/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "HEASARC Masaüstü: NASA yüksek enerji arşivi",
  description:
    "NASA HEASARC FTP arşivini pencereli bir masaüstünde gezin, FITS verisini ve uzay görüntülerini tarayıcıda işleyin.",
};

export const viewport: Viewport = { themeColor: "#0a0203", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="tr">
      <body className="font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
