/**
 * Entrega do vídeo pronto. O bucket é PRIVADO (D-005): o navegador nunca recebe um caminho
 * permanente, só um link assinado que expira.
 *   STORAGE_PROVEDOR=supabase  link assinado do Supabase Storage (chave service_role, só aqui no servidor)
 *   STORAGE_PROVEDOR=disco     desenvolvimento: o arquivo sai de .render/storage pela própria rota
 */
import "server-only";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

export const VALIDADE_LINK_S = 60 * 60; // 1 h; quem volta depois gera outro em "meus vídeos"

export const storageEmDisco = () => (process.env.STORAGE_PROVEDOR ?? "disco") === "disco";

export function arquivoLocal(caminho: string): string {
  if (process.env.VERCEL) throw new Error("storage em disco não roda na Vercel");
  // Só desenvolvimento; o comentário evita que o build empacote o repositório inteiro.
  const raiz = resolve(/*turbopackIgnore: true*/ process.cwd(), "../..", process.env.STORAGE_PASTA_LOCAL ?? ".render/storage");
  const abs = resolve(/*turbopackIgnore: true*/ raiz, caminho);
  if (!abs.startsWith(raiz + "/")) throw new Error("caminho fora do storage");
  return abs;
}

export async function linkAssinado(caminho: string, baixarComo?: string): Promise<string> {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) throw new Error("STORAGE_PROVEDOR=supabase exige SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY");
  const cliente = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await cliente.storage
    .from(process.env.STORAGE_BUCKET ?? "noel")
    .createSignedUrl(caminho, VALIDADE_LINK_S, baixarComo ? { download: baixarComo } : undefined);
  if (error || !data) throw new Error(`link assinado falhou: ${error?.message}`);
  return data.signedUrl;
}

/** Nome de arquivo amigável para o download ("video-noel-maria-eduarda.mp4"). */
export function nomeDoArquivo(nomeCrianca: string): string {
  const base = nomeCrianca.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `video-noel-${base || "presente"}.mp4`;
}
