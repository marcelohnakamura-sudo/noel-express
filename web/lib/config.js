// Toda a configuração vem de variáveis de ambiente (Vercel → Settings → Environment Variables).
// Sem as chaves, o sistema roda em modo simulado: pagamento falso e banco em memória.
import os from "node:os";
import path from "node:path";
import { existsSync } from "node:fs";

const env = process.env;

function temPrograma(nome) {
  return (env.PATH || "").split(path.delimiter).some((d) => d && existsSync(path.join(d, nome)));
}

export const CONFIG = {
  marca: env.NOEL_MARCA || "Noel Express",
  preco: Number(env.NOEL_PRECO || 4.9),
  urlPublica: (env.NOEL_URL_PUBLICA || "").replace(/\/$/, ""),
  tmp: env.NOEL_TMP || path.join(os.tmpdir(), "noel"),

  mercadoPago: { token: env.MERCADOPAGO_ACCESS_TOKEN || "" },
  supabase: {
    url: (env.SUPABASE_URL || "").replace(/\/$/, ""),
    chave: env.SUPABASE_SERVICE_ROLE_KEY || "",
    bucket: env.SUPABASE_BUCKET_VIDEOS || "videos",
  },
  tts: {
    // Sem chave de voz: espeak se existir (desenvolvimento); senão, vídeo sem narração
    // (a Vercel não tem espeak). Nunca deixar o render quebrar por falta de voz.
    provedor: env.TTS_PROVEDOR || (env.FAL_KEY ? "fal" : env.ELEVENLABS_API_KEY ? "elevenlabs"
      : temPrograma("espeak-ng") ? "espeak" : "silencio"),
    // Voz escolhida pelo dono: Kokoro pt-BR, voz "pm_santa" (via fal.ai)
    fal: {
      chave: env.FAL_KEY || "",
      modelo: env.FAL_TTS_MODELO || "fal-ai/kokoro/brazilian-portuguese",
      voz: env.FAL_TTS_VOZ || "pm_santa",
      velocidade: Number(env.FAL_TTS_VELOCIDADE || 0.95),
    },
    elevenlabs: {
      chave: env.ELEVENLABS_API_KEY || "",
      voz: env.ELEVENLABS_VOICE_ID || "",
      modelo: env.ELEVENLABS_MODEL || "eleven_multilingual_v2",
    },
  },
  simuladoAprovaEmS: Number(env.SIMULADO_APROVA_EM_S || 6),
  linkValidadeS: 7 * 24 * 3600,
};

export const pagamentoSimulado = () => !CONFIG.mercadoPago.token;
export const bancoSimulado = () => !(CONFIG.supabase.url && CONFIG.supabase.chave);
