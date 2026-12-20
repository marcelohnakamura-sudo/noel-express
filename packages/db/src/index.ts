import postgres from "postgres";

export * from "./pedidos";
export * from "./fila";
export * from "./tts-cache";
export * from "./travas";

/** Cliente Postgres compartilhado entre web e worker. */
/**
 * Conexão com o Postgres. No Supabase (D-005), use o pooler (Supavisor):
 * - porta 6543 (modo transação) no site, que é serverless na Vercel: não aceita prepared
 *   statements, então eles são desligados automaticamente nessa porta;
 * - porta 5432 do pooler (modo sessão) no worker e nas migrações.
 */
export function criarConexao(url = process.env.DATABASE_URL, opcoes: postgres.Options<Record<string, postgres.PostgresType>> = {}) {
  if (!url) throw new Error("DATABASE_URL não definida (veja .env.example)");
  const modoTransacao = /:6543(\/|$)/.test(url) || process.env.DATABASE_SEM_PREPARE === "1";
  return postgres(url, { max: 5, onnotice: () => {}, ...(modoTransacao ? { prepare: false } : {}), ...opcoes });
}

export type Conexao = ReturnType<typeof criarConexao>;
