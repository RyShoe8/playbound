import localFont from "next/font/local";

/** Barlow Condensed for guide headlines and DM Sans for their text, both under the Open Font License. */
const display = localFont({
  src: "./fonts/barlow-condensed.woff2",
  weight: "700",
  variable: "--font-guide-display",
  display: "swap",
});
const body = localFont({
  src: [
    { path: "./fonts/dm-sans.woff2", weight: "400" },
    { path: "./fonts/dm-sans-bold.woff2", weight: "600 900" },
  ],
  variable: "--font-guide-body",
  display: "swap",
});

export const guideFonts = `${display.variable} ${body.variable}`;
