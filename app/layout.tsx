import type { Metadata } from "next";
import Script from "next/script";
import { Geist, Geist_Mono } from "next/font/google";
import { Analytics } from "@/components/analytics";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "WalletLens — see where your money goes",
  description:
    "Connect your accounts to track spending, surface hidden subscriptions, and know what's leaving your account next.",
};

/** Applies the saved theme before first paint so the page never flashes light. */
const THEME_SCRIPT = `
try {
  var t = localStorage.getItem('wl-theme');
  if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t);
} catch (e) {}
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full`}
      suppressHydrationWarning
    >
      <body className="min-h-full app-gradient">
        {/* Runs before paint so the saved theme never flashes. React 19 warns
            about <script> inside components, so this ships as next/script with
            beforeInteractive, which Next hoists into the document head. */}
        <Script id="wl-theme" strategy="beforeInteractive">
          {THEME_SCRIPT}
        </Script>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
