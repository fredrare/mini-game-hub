import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Arcade — a cozy minigame hub",
  description:
    "A small, cozy hub of minimalist minigames. Featuring Zip: draw one line that connects the numbers and fills every square.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#f1ead9",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        {/* Subtle film grain over the whole app (SVG fractal noise). */}
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 -z-10 opacity-[0.045]"
        >
          <svg className="h-full w-full">
            <filter id="bg-grain">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.85"
                numOctaves={2}
                stitchTiles="stitch"
              />
              <feColorMatrix type="saturate" values="0" />
            </filter>
            <rect width="100%" height="100%" filter="url(#bg-grain)" />
          </svg>
        </div>
        {children}
      </body>
    </html>
  );
}
