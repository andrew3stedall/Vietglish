import type { Metadata, Viewport } from "next";
import { InstallPrompt } from "./install-prompt";
import { CAPTURE_SCRIPT } from "./install-script";
import "./globals.css";

export const metadata: Metadata = {
  title: "Vietglish",
  description: "Live Vietnamese ↔ English interpreter that speaks in your own voice",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Vietglish", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f4ee",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* Catches the browser's install offer before React loads: see app/install-script.ts. */}
        <script dangerouslySetInnerHTML={{ __html: CAPTURE_SCRIPT }} />
      </head>
      <body>
        {children}
        <InstallPrompt />
      </body>
    </html>
  );
}
