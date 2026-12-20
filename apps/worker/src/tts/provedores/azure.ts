/**
 * Azure Speech (vozes neurais pt-BR) — candidato do teste cego.
 * Prosódia mais lenta e grave para soar como um senhor; ajustável por variável.
 */
import type { ProvedorTTS } from "../index";
import { baixarAudio, exigir, hashParametros } from "./comum";

export function escaparXml(texto: string): string {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

export function montarSsml(texto: string, voz: string, rate: string, pitch: string): string {
  return (
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="pt-BR">` +
    `<voice name="${escaparXml(voz)}"><prosody rate="${escaparXml(rate)}" pitch="${escaparXml(pitch)}">${escaparXml(texto)}</prosody></voice></speak>`
  );
}

export class TTSAzure implements ProvedorTTS {
  readonly vozHash: string;
  private readonly chave: string;
  private readonly regiao: string;
  private readonly voz: string;
  private readonly rate: string;
  private readonly pitch: string;

  constructor(env: Record<string, string | undefined> = process.env) {
    this.chave = exigir(env, "TTS_AZURE_KEY");
    this.regiao = exigir(env, "TTS_AZURE_REGIAO");
    this.voz = env.TTS_AZURE_VOZ ?? "pt-BR-AntonioNeural";
    this.rate = env.TTS_AZURE_RATE ?? "-8%";
    this.pitch = env.TTS_AZURE_PITCH ?? "-8%";
    this.vozHash = `azure-${hashParametros({ v: this.voz, r: this.rate, p: this.pitch })}`;
  }

  readonly descricao = () => `Azure Speech (${this.voz}, rate ${this.rate}, pitch ${this.pitch})`;

  async sintetizar(texto: string, destino: string): Promise<void> {
    await baixarAudio(
      `https://${encodeURIComponent(this.regiao)}.tts.speech.microsoft.com/cognitiveservices/v1`,
      {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": this.chave,
          "Content-Type": "application/ssml+xml",
          "X-Microsoft-OutputFormat": "audio-48khz-96kbitrate-mono-mp3",
          "User-Agent": "noel-express-teste-voz",
        },
        body: montarSsml(texto, this.voz, this.rate, this.pitch),
      },
      destino,
    );
  }
}
