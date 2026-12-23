import localFont from "next/font/local";

/** One voice, from very narrow to very wide. Width is animated, so the whole axis ships. */
export const anybody = localFont({
  src: "../assets/fonts/Anybody.woff2",
  weight: "400 900",
  display: "swap",
  variable: "--font-anybody",
  declarations: [{ prop: "font-stretch", value: "50% 150%" }],
  fallback: ["system-ui", "sans-serif"],
});

export const martian = localFont({
  src: "../assets/fonts/MartianMono.woff2",
  weight: "100 800",
  display: "swap",
  variable: "--font-martian",
  declarations: [{ prop: "font-stretch", value: "75% 112.5%" }],
  fallback: ["ui-monospace", "monospace"],
});
