import type { Metadata, Viewport } from "next";
import { Stage } from "@/components/stage/Stage";
import { anybody, martian } from "@/lib/fonts";
import { getAppOrigin } from "@/lib/security";
import "./globals.css";
import "./show.css";
import "./show-early.css";
import "./show-late.css";
import "./board.css";

const title = "AgentRecap. Your agents saw everything.";
const description = "One command turns your coding agents' logs into a 2026 recap. It reads them on your machine, and nothing is uploaded until you say so.";

export const metadata: Metadata = {
  metadataBase: new URL(getAppOrigin()),
  title,
  description,
  openGraph: { title, description, type: "website", siteName: "AgentRecap" },
  twitter: { card: "summary_large_image", title, description },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${anybody.variable} ${martian.variable}`}>
      <body>
        <Stage>{children}</Stage>
      </body>
    </html>
  );
}
