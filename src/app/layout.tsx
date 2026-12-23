import { Analytics } from "@vercel/analytics/next";
import type { Metadata } from "next";
import { Hanken_Grotesk, JetBrains_Mono, Newsreader } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

/* Titles, quotes and big numbers. opsz lets the serif tighten up at headline sizes. These are
   Google's own Newsreader files cut to the weights the public pages use: next/font/google
   cannot fix the weight and keep opsz, and every weight together is 100 KB more. */
const display = localFont({
  src: [
    { path: "../fonts/newsreader-400.woff2", weight: "400", style: "normal" },
    { path: "../fonts/newsreader-400-italic.woff2", weight: "400", style: "italic" },
  ],
  // displayFull comes next in the stack and brings its own size-matched fallback.
  adjustFontFallback: false,
  variable: "--f-display-site",
});

// Subheadings, all below the fold: a family of its own so it is not preloaded with the two above,
// which would hold back the stylesheet and the first paint.
const displayMedium = localFont({
  src: "../fonts/newsreader-500.woff2",
  weight: "500",
  preload: false,
  adjustFontFallback: false,
  variable: "--f-display-site-medium",
});

// Every weight and script: the Studio's bold labels, and any character the files above lack.
// Not preloaded, so a page that needs neither never downloads it. See --f-display in tokens.css.
const displayFull = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  preload: false,
  variable: "--f-display-full",
});

// Everything read or clicked: body copy, navigation, buttons, labels and captions.
const body = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--f-body",
});

// Machine data only (timecode, frame rate, slate boards, durations), so one weight is enough.
const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: "400",
  fallback: ["ui-monospace", "Consolas", "monospace"],
  variable: "--f-mono",
});

export const metadata: Metadata = {
  title: "madhu.edit",
  description: "Portfolio foundation for N Madhu Kumar.",
  // The mark in the browser tab and on a bookmark. One SVG covers every size,
  // and naming it here is what puts the <link> in the head - a file sitting in
  // public/ is served but never declared.
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    shortcut: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    // iOS ignores an SVG here; it rounds the corners itself, so this one is a full square.
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

type RootLayoutProps = Readonly<{
  children: React.ReactNode;
}>;

export default async function RootLayout({ children }: RootLayoutProps) {
  return (
    // suppressHydrationWarning: the public layout's scale script sets zoom on <html> before hydration.
    <html
      suppressHydrationWarning
      lang="en"
      data-theme="dark"
      data-scroll-behavior="smooth"
      className={`${display.variable} ${displayMedium.variable} ${displayFull.variable} ${body.variable} ${mono.variable}`}
    >
      <body>
        {children}
        {/* Only Vercel serves /_vercel/insights; the Cloudflare build (public site) would 404 on it. */}
        {process.env.VERCEL && <Analytics />}
      </body>
    </html>
  );
}
