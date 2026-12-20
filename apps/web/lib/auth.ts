/**
 * Login por código de uso único enviado por e-mail (D-005).
 *   AUTH_PROVEDOR=supabase  Supabase Auth: signInWithOtp + verifyOtp({ type: "email" }).
 *   AUTH_PROVEDOR=falso     desenvolvimento: o código aparece no console do servidor; sessão em
 *                           cookie assinado com SEGREDO_SESSAO. Recusado na Vercel.
 *
 * Validado no código do @supabase/auth-js 2.120.1 (docs on-line bloqueadas nesta sessão):
 *   - código e link mágico são o MESMO mecanismo; o e-mail só traz o código se o modelo
 *     "Magic Link" do projeto usar {{ .Token }} no lugar de {{ .ConfirmationURL }};
 *   - signInWithOtp cria o usuário se não existir (shouldCreateUser padrão true);
 *   - por padrão, um código a cada 60 s por usuário;
 *   - a verificação é verifyOtp({ email, token, type: "email" }).
 * Detalhes e o que ainda falta conferir no painel: docs/deploy.md, "Divergências a validar".
 */
import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

export type ResultadoEnvio = { ok: true } | { ok: false; motivo: "email_invalido" | "aguarde" | "falha" };
export type ResultadoVerificacao = { ok: true } | { ok: false; motivo: "codigo_invalido" | "falha" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const normalizarEmail = (e: string) => e.trim().toLowerCase();

function provedor(): "supabase" | "falso" {
  const p = process.env.AUTH_PROVEDOR ?? "falso";
  if (p === "supabase") return p;
  if (p !== "falso") throw new Error(`AUTH_PROVEDOR "${p}" desconhecido`);
  if (process.env.VERCEL) throw new Error("AUTH_PROVEDOR=falso não roda na Vercel: use supabase");
  return p;
}

export async function enviarCodigo(emailBruto: string): Promise<ResultadoEnvio> {
  const email = normalizarEmail(emailBruto);
  if (!EMAIL.test(email) || email.length > 200) return { ok: false, motivo: "email_invalido" };
  return provedor() === "supabase" ? supabaseEnviar(email) : falsoEnviar(email);
}

export async function verificarCodigo(emailBruto: string, codigoBruto: string): Promise<ResultadoVerificacao> {
  const email = normalizarEmail(emailBruto);
  const codigo = codigoBruto.replace(/\D/g, "");
  if (!EMAIL.test(email) || codigo.length < 6 || codigo.length > 10) return { ok: false, motivo: "codigo_invalido" };
  return provedor() === "supabase" ? supabaseVerificar(email, codigo) : falsoVerificar(email, codigo);
}

/** E-mail da sessão atual (minúsculo) ou null. */
export async function emailDaSessao(): Promise<string | null> {
  return provedor() === "supabase" ? supabaseEmail() : falsoEmail();
}

export async function sair(): Promise<void> {
  if (provedor() === "supabase") await (await clienteSupabase()).auth.signOut();
  else (await cookies()).delete(COOKIE_FALSO);
}

// ---------------------------------------------------------------- Supabase

export async function clienteSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !chave) throw new Error("AUTH_PROVEDOR=supabase exige NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const jar = await cookies();
  return createServerClient(url, chave, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (lista) => {
        try {
          for (const { name, value, options } of lista) jar.set(name, value, options);
        } catch {
          // Server Component não grava cookie; o proxy.ts renova a sessão nas requisições seguintes.
        }
      },
    },
  });
}

async function supabaseEnviar(email: string): Promise<ResultadoEnvio> {
  const { error } = await (await clienteSupabase()).auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (!error) return { ok: true };
  if (error.status === 429) return { ok: false, motivo: "aguarde" };
  console.error("auth: envio do código falhou", error.status, error.code);
  return { ok: false, motivo: "falha" };
}

async function supabaseVerificar(email: string, token: string): Promise<ResultadoVerificacao> {
  const { data, error } = await (await clienteSupabase()).auth.verifyOtp({ email, token, type: "email" });
  if (!error && data.session) return { ok: true };
  if (error && error.status && error.status >= 500) {
    console.error("auth: verificação falhou", error.status, error.code);
    return { ok: false, motivo: "falha" };
  }
  return { ok: false, motivo: "codigo_invalido" };
}

async function supabaseEmail(): Promise<string | null> {
  // getUser() confere o token no servidor do Supabase (getSession() só lê o cookie).
  const { data } = await (await clienteSupabase()).auth.getUser();
  return data.user?.email ? normalizarEmail(data.user.email) : null;
}

// ---------------------------------------------------------------- Falso (desenvolvimento)

const COOKIE_FALSO = "noel_sessao_dev";
const VALIDADE_CODIGO_MS = 10 * 60_000;
const VALIDADE_SESSAO_S = 7 * 24 * 3600;
type CodigoPendente = { codigo: string; expira: number; tentativas: number; enviadoEm: number };
const g = globalThis as unknown as { __noelCodigos?: Map<string, CodigoPendente> };
const codigos = () => (g.__noelCodigos ??= new Map());

function segredo(): string {
  const s = process.env.SEGREDO_SESSAO ?? "";
  if (s.length < 16) throw new Error("SEGREDO_SESSAO ausente ou curto (mínimo 16 caracteres)");
  return s;
}
const assinar = (dado: string) => createHmac("sha256", segredo()).update(dado).digest("base64url");

async function falsoEnviar(email: string): Promise<ResultadoEnvio> {
  const antigo = codigos().get(email);
  if (antigo && Date.now() - antigo.enviadoEm < 60_000) return { ok: false, motivo: "aguarde" };
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0");
  codigos().set(email, { codigo, expira: Date.now() + VALIDADE_CODIGO_MS, tentativas: 0, enviadoEm: Date.now() });
  console.log(`[auth falso] código de ${email}: ${codigo}`);
  return { ok: true };
}

async function falsoVerificar(email: string, codigo: string): Promise<ResultadoVerificacao> {
  const p = codigos().get(email);
  if (!p || p.expira < Date.now() || ++p.tentativas > 5) return { ok: false, motivo: "codigo_invalido" };
  const a = Buffer.from(p.codigo);
  const b = Buffer.from(codigo);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, motivo: "codigo_invalido" };
  codigos().delete(email);
  const corpo = Buffer.from(JSON.stringify({ e: email, x: Math.floor(Date.now() / 1000) + VALIDADE_SESSAO_S })).toString("base64url");
  (await cookies()).set(COOKIE_FALSO, `${corpo}.${assinar(corpo)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: VALIDADE_SESSAO_S,
  });
  return { ok: true };
}

async function falsoEmail(): Promise<string | null> {
  const valor = (await cookies()).get(COOKIE_FALSO)?.value;
  if (!valor) return null;
  const [corpo, assinatura] = valor.split(".");
  if (!corpo || !assinatura) return null;
  const esperado = Buffer.from(assinar(corpo));
  const recebido = Buffer.from(assinatura);
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return null;
  try {
    const { e, x } = JSON.parse(Buffer.from(corpo, "base64url").toString()) as { e: string; x: number };
    return x > Date.now() / 1000 ? e : null;
  } catch {
    return null;
  }
}
