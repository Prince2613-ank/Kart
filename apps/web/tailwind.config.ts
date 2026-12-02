import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        kart: {
          blue: "#2874F0",
          yellow: "#FFE500",
          orange: "#FB641B",
          amber: "#FF9F00",
          bg: "#F1F3F6",
          green: "#388E3C",
        },
      },
    },
  },
  plugins: [],
};

export default config;
