import { Dela_Gothic_One, Zen_Kaku_Gothic_New } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { AuthProvider } from "@/components/AuthProvider";
import { ToastProvider } from "@/components/Toaster";

const display = Dela_Gothic_One({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const body = Zen_Kaku_Gothic_New({
  weight: ["400", "500", "700"],
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

const DESCRIPTION = "Discover, track and get recommendations for anime";

export const metadata = {
  // Absolute URLs for social previews. Set NEXT_PUBLIC_SITE_URL to the deployed address.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: { default: "AniMark · Discover and track anime", template: "%s · AniMark" },
  description: DESCRIPTION,
  applicationName: "AniMark",
  openGraph: { siteName: "AniMark", type: "website", title: "AniMark · Discover and track anime", description: DESCRIPTION },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} h-full`}>
      <body className="min-h-full flex flex-col font-sans">
        <ToastProvider>
          <AuthProvider>
            <Navbar />
            {/* clip: 100vw includes a classic scrollbar, so full-bleed rows can overshoot by a few px */}
            <main className="flex-1 overflow-x-clip">{children}</main>
            <Footer />
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
