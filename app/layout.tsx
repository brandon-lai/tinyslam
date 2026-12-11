import type { Metadata, Viewport } from "next";
import { Newsreader, Silkscreen } from "next/font/google";

import "./globals.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

// Two faces, both SIL Open Font License: Silkscreen for pixel labels, the scoreboard and
// keycaps; Newsreader for menus, sentences and the post-match screen.
const pixel = Silkscreen({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-pixel", display: "swap" });
const serif = Newsreader({ subsets: ["latin"], variable: "--font-serif", display: "swap", style: ["normal", "italic"] });

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://tinyslam.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Tinyslam", template: "%s · Tinyslam" },
  description: "Keyboard tennis on a tiny floating club island. Hold to charge, release on the bounce, and play the CPU, a friend, or the ranked ladder.",
  applicationName: "Tinyslam",
  openGraph: {
    title: "Tinyslam",
    description: "Keyboard tennis on a tiny floating club island.",
    siteName: "Tinyslam",
    type: "website",
  },
  twitter: { card: "summary_large_image", title: "Tinyslam", description: "Keyboard tennis on a tiny floating club island." },
};

export const viewport: Viewport = {
  themeColor: "#f8f4ea",
  colorScheme: "light",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={cn("antialiased", pixel.variable, serif.variable)}>
      <body>
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  );
}
