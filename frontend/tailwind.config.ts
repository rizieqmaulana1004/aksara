import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: "#052359", deep: "#03173C", soft: "#223A70" },
        ember: { DEFAULT: "#B45309", bright: "#FD8A42", deep: "#9B4500" },
        paper: "#FBF7F0",
        ink: "#191C1E",
      },
      fontFamily: {
        // Font stacks (no next/font/google fetch) so `next build` works offline.
        // If Fraunces/Overpass are installed locally they are used; otherwise
        // graceful serif/sans fallbacks render.
        display: ["Fraunces", "Georgia", "'Times New Roman'", "serif"],
        headline: ["Fraunces", "Georgia", "'Times New Roman'", "serif"],
        body: ["Overpass", "system-ui", "-apple-system", "'Segoe UI'", "sans-serif"],
        sans: ["Overpass", "system-ui", "-apple-system", "'Segoe UI'", "sans-serif"],
      },
      boxShadow: {
        card: "0 10px 30px rgba(5, 35, 89, 0.12)",
      },
    },
  },
  plugins: [],
};

export default config;
