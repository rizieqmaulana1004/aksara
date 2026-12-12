import type { Config } from "tailwindcss";

// Aksara design tokens — deep navy + warm ember on warm paper.
// Identity from the original mockup (navy/orange, Fraunces + Overpass),
// refined for contrast, depth, and a literary feel.
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: "#0A2A5E",
          deep: "#051A3D",
          deeper: "#030F26",
          soft: "#1E3E74",
          mist: "#DCE6F5",
        },
        ember: {
          DEFAULT: "#D95D0E",
          bright: "#FD8A42",
          deep: "#A84508",
          soft: "#FDEBDC",
        },
        gold: { DEFAULT: "#C9A227", bright: "#E7C65A" },
        paper: { DEFAULT: "#FAF5EC", warm: "#F3EAD9", card: "#FFFDF8" },
        ink: { DEFAULT: "#1C2333", soft: "#46506B" },
      },
      fontFamily: {
        // next/font variables set in app/layout.tsx; stacks as fallback.
        display: ["var(--font-display)", "Fraunces", "Georgia", "'Times New Roman'", "serif"],
        headline: ["var(--font-display)", "Fraunces", "Georgia", "'Times New Roman'", "serif"],
        reader: ["var(--font-reader)", "Georgia", "'Times New Roman'", "serif"],
        body: ["var(--font-body)", "Overpass", "system-ui", "-apple-system", "'Segoe UI'", "sans-serif"],
        sans: ["var(--font-body)", "Overpass", "system-ui", "-apple-system", "'Segoe UI'", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(5,26,61,0.06), 0 8px 24px -8px rgba(5,26,61,0.16)",
        lift: "0 2px 4px rgba(5,26,61,0.08), 0 20px 40px -12px rgba(5,26,61,0.30)",
        cover: "0 2px 6px rgba(3,15,38,0.35), 0 18px 36px -12px rgba(3,15,38,0.55)",
        glow: "0 6px 24px -6px rgba(217,93,14,0.55)",
        inset: "inset 0 1px 0 rgba(255,255,255,0.14)",
      },
      borderRadius: {
        "4xl": "2rem",
      },
      keyframes: {
        "fade-up": {
          from: { opacity: "0", transform: "translateY(14px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        shimmer: {
          from: { backgroundPosition: "-400px 0" },
          to: { backgroundPosition: "400px 0" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.6s cubic-bezier(0.22,1,0.36,1) both",
        shimmer: "shimmer 1.6s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
