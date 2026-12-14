import type { Config } from "tailwindcss";

// Novelovia design tokens — light mode: white + ice blue only;
// dark mode: graphite gray background + ice blue accent (Maulana, 2026-12-13).
// No gradients: every accent surface is a solid color.
// Typography: Plus Jakarta Sans (UI/headings) + Newsreader (reader).
const config: Config = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          // Desaturated ink-navy: headings read as printed ink, not
          // saturated SaaS blue. Deep/deeper stay for dark grounds.
          DEFAULT: "#1D2B3A",
          deep: "#051A3D",
          deeper: "#030F26",
          soft: "#1E3E74",
          mist: "#DCE6F5",
        },
        ice: {
          // DEFAULT stays the bright accent (highlights, logo, small
          // marks). Filled primary buttons use `calm` instead: the
          // saturated cyan read as neon at button size, while the
          // deeper calm blue pairs with white text in both modes.
          DEFAULT: "#38BDF8",
          bright: "#A5F3FC",
          deep: "#0369A1",
          soft: "#E0F2FE",
          calm: "#0369A1",
          calmHover: "#075985",
          // Same calm blue in dark mode too (Maulana, 2026-12-15:
          // the brighter #0284C7 read as a neon button on graphite).
          calmDark: "#0369A1",
        },
        // Muted gold, small coin marks only — never a surface fill.
        coin: {
          DEFAULT: "#A97B24",
          soft: "#F6EBCB",
          bright: "#D9B36A",
        },
        // Muted destructive red (outline style, see .aks-btn-danger).
        danger: {
          DEFAULT: "#B42318",
          soft: "#FEF3F2",
          bright: "#F97066",
        },
        // Dark-mode neutrals: graphite grays that pair with ice blue.
        graphite: {
          DEFAULT: "#111113",
          surface: "#1C1C1F",
          raised: "#26262B",
          border: "#2E2E33",
          text: "#F4F4F5",
          muted: "#A1A1AA",
        },
        paper: { DEFAULT: "#FFFFFF", warm: "#EFF9FF", card: "#FFFFFF" },
        // Neutral blue-black ink (was saturated navy #0A2547, the main
        // "generic dark-blue SaaS" tell in light mode).
        ink: { DEFAULT: "#21262B", soft: "#4E5A66" },
      },
      fontFamily: {
        // next/font variables set in app/layout.tsx; stacks as fallback.
        // Headings/UI: Plus Jakarta Sans. Reading column: Newsreader.
        display: ["var(--font-body)", "'Plus Jakarta Sans'", "system-ui", "-apple-system", "'Segoe UI'", "sans-serif"],
        headline: ["var(--font-body)", "'Plus Jakarta Sans'", "system-ui", "-apple-system", "'Segoe UI'", "sans-serif"],
        reader: ["var(--font-reader)", "Newsreader", "Georgia", "'Times New Roman'", "serif"],
        body: ["var(--font-body)", "'Plus Jakarta Sans'", "system-ui", "-apple-system", "'Segoe UI'", "sans-serif"],
        sans: ["var(--font-body)", "'Plus Jakarta Sans'", "system-ui", "-apple-system", "'Segoe UI'", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(16,24,40,0.04), 0 4px 16px -6px rgba(16,24,40,0.08)",
        lift: "0 2px 4px rgba(16,24,40,0.05), 0 12px 32px -12px rgba(16,24,40,0.14)",
        cover: "0 1px 3px rgba(16,24,40,0.18), 0 12px 28px -10px rgba(16,24,40,0.35)",
        accent: "0 4px 14px -6px rgba(3,105,161,0.28)",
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
