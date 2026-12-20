import postgres from "postgres";

export * from "./pedidos";
export * from "./fila";
export * from "./tts-cache";

/** Cliente Postgres compartilhado entre web e worker. */
export function criarConexao(url = process.env.DATABASE_URL, opcoes: postgres.Options<Record<string, postgres.PostgresType>> = {}) {
  if (!url) throw new Error("DATABASE_URL não definida (veja .env.example)");
  return postgres(url, { max: 5, onnotice: () => {}, ...opcoes });
}

export type Conexao = ReturnType<typeof criarConexao>;
