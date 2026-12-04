import type { NextConfig } from "next";

// `next dev` blocks its own scripts and hot-reload socket for pages opened from
// any host other than localhost, so the app never starts on a phone. Allow
// Tailscale (*.ts.net) and private LAN addresses, plus anything in DEV_ORIGINS
// (comma-separated hostnames, e.g. "mybox.local,*.example.com").
// This only affects the dev server; `next start` ignores it.
const extra = (process.env.DEV_ORIGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  // Native addon for on-device voice recognition (lib/voiceprints.ts); load it from node_modules as is.
  serverExternalPackages: ["sherpa-onnx-node"],
  // No Next.js badge in the corner while using the app through `next dev`; build and runtime errors still show.
  devIndicators: false,
  allowedDevOrigins: ["**.ts.net", "10.**", "192.168.**", "172.**", "*.local", ...extra],
  // The old one-screen-per-language addresses. Each language is now an act the user makes on /.
  redirects: async () => [{ source: "/:lang(vietglish|hinglish)", destination: "/", permanent: false }],
};

export default nextConfig;
