import { join } from "node:path";
import type { NextConfig } from "next";

// Um único .env, na raiz do monorepo (o mesmo do worker).
try {
  process.loadEnvFile(join(import.meta.dirname ?? process.cwd(), "../../.env"));
} catch {
  // sem .env: padrões locais (Pix simulado, storage em disco)
}

const config: NextConfig = {
  // Pacotes do monorepo são publicados como TypeScript puro.
  transpilePackages: ["@noel/core", "@noel/db", "@noel/pagamentos"],
  // Bibliotecas só de servidor (driver do Postgres).
  serverExternalPackages: ["postgres"],
  poweredByHeader: false,
};

export default config;
