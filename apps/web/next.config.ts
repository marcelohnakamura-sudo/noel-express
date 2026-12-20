import type { NextConfig } from "next";

const config: NextConfig = {
  // Pacotes do monorepo são publicados como TypeScript puro.
  transpilePackages: ["@noel/core", "@noel/db"],
  poweredByHeader: false,
};

export default config;
