import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        wa: {
          primary: "#075E54",
          teal: "#128C7E",
          green: "#25D366",
          lightGreen: "#DCF8C6",
          chatBg: "#EFEAE2",
          appBg: "#F0F2F5",
          panelBg: "#F0F2F5",
          incoming: "#F4F6F8",
          textPrimary: "#111B21",
          textSecondary: "#667781",
          border: "#E9EDEF",
          readBlue: "#53BDEB",
        },
      },
      fontFamily: {
        sans: [
          "Segoe UI",
          "Helvetica Neue",
          "Helvetica",
          "Lucida Grande",
          "Arial",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
