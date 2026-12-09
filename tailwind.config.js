/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: [
    "./app/**/*.{js,jsx}",
    "./components/**/*.{js,jsx}",
  ],
  theme: {
    extend: {
      colors: {
        paper: "var(--bg)",
        paperdim: "var(--bg-dim)",
        surface: "var(--surface)",
        ink: "var(--ink)",
        inksoft: "var(--ink-soft)",
        line: "var(--line)",
        accent: "var(--accent)",
        accentsoft: "var(--accent-soft)",
        accentink: "var(--accent-ink)",
      },
      fontFamily: {
        display: ["var(--font-manrope)", "Manrope", "sans-serif"],
        sans: ["var(--font-inter)", "Inter", "sans-serif"],
        mono: ["var(--font-jetbrains-mono)", '"JetBrains Mono"', "monospace"],
      },
    },
  },
  plugins: [],
};
