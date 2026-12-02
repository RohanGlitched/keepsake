import type { Metadata, Viewport } from "next";
import { Gloock, Hanken_Grotesk, Caveat } from "next/font/google";
import "./globals.css";
import "./components.css";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";

const gloock = Gloock({ subsets: ["latin"], weight: "400", variable: "--f-gloock", display: "swap" });
const hanken = Hanken_Grotesk({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--f-hanken", display: "swap" });
const caveat = Caveat({ subsets: ["latin"], weight: "500", variable: "--f-caveat", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3103"),
  title: { default: "Keepsake: give a slice of something real", template: "%s | Keepsake" },
  description:
    "Gift a slice of the S&P 500, gold, Bitcoin or dollars as a link or a printed card. They open it in their own currency, with no crypto knowledge needed.",
  openGraph: { siteName: "Keepsake", type: "website" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f1f0f6" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1121" },
  ],
  width: "device-width",
  initialScale: 1,
};

const themeScript = `try{var t=localStorage.getItem("keepsake.theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${gloock.variable} ${hanken.variable} ${caveat.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <a href="#main" className="sr-only">Skip to content</a>
        <SiteHeader />
        <main id="main">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
