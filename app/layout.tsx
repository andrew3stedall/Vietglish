import type { Metadata, Viewport } from "next";
import "@ui-sdk/core/web.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Vietglish",
  description: "Live Vietnamese ↔ English interpreter that speaks in your own voice",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
