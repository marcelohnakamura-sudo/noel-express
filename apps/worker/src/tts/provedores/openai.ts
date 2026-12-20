/**
 * OpenAI TTS (modelo com instrução de estilo) — candidato do teste cego.
 * Conferir na documentação antes de usar em produção: modelo, vozes e campo de instruções.
 */
import type { ProvedorTTS } from "../index";
import { baixarAudio, exigir, hashParametros } from "./comum";

export const INSTRUCOES_PAPAI_NOEL =
  "Você é o Papai Noel falando com uma criança brasileira. Voz de senhor idoso, grave, calorosa e alegre; " +
  "ritmo calmo, sorriso na voz, carinho e entusiasmo. Português do Brasil, pronúncia clara dos nomes próprios.";

export class TTSOpenAI implements ProvedorTTS {
  readonly vozHash: string;
  private readonly chave: string;
  private readonly modelo: string;
  private readonly voz: string;

  constructor(env: Record<string, string | undefined> = process.env) {
    this.chave = exigir(env, "TTS_OPENAI_API_KEY");
    this.modelo = env.TTS_OPENAI_MODELO ?? "gpt-4o-mini-tts";
    this.voz = env.TTS_OPENAI_VOZ ?? "onyx";
    this.vozHash = `openai-${hashParametros({ m: this.modelo, v: this.voz, i: INSTRUCOES_PAPAI_NOEL })}`;
  }

  readonly descricao = () => `OpenAI (${this.modelo}, voz ${this.voz})`;

  async sintetizar(texto: string, destino: string): Promise<void> {
    await baixarAudio(
      "https://api.openai.com/v1/audio/speech",
      {
        method: "POST",
        headers: { Authorization: `Bearer ${this.chave}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: this.modelo, voice: this.voz, input: texto, instructions: INSTRUCOES_PAPAI_NOEL, response_format: "mp3" }),
      },
      destino,
    );
  }
}
