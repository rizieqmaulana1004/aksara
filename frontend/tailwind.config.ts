import type { Config } from "tailwindcss";

// Aksara design tokens — light mode: white + ice blue only;
// dark mode: dark blue background + ice blue accent (Maulana, 2026-12-13).
// No gradients: every accent surface is a solid color.
// Typography identity from the original mockup (Fraunces + Overpass).
const config: Config = {
  darkMode: "class",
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
        ice: {
          DEFAULT: "#38BDF8",
          bright: "#A5F3FC",
          deep: "#0369A1",
          soft: "#E0F2FE",
        },
        paper: { DEFAULT: "#FFFFFF", warm: "#EFF9FF", card: "#FFFFFF" },
        ink: { DEFAULT: "#0A2547", soft: "#3D5A78" },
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
        accent: "0 6px 24px -6px rgba(56,189,248,0.45)",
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
      },
      animation: {
        "fade-up": "fade-up 0.6s cubic-bezier(0.22,1,0.36,1) both",
      },
    },
  },
  plugins: [],
};

export default config;
