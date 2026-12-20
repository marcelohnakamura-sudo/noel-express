/**
 * ElevenLabs — candidato do teste cego (docs/teste-cego-voz).
 * Conferir na documentação antes de usar em produção: endpoint, modelo e voice_settings.
 */
import type { ProvedorTTS } from "../index";
import { baixarAudio, exigir, hashParametros } from "./comum";

export class TTSElevenLabs implements ProvedorTTS {
  readonly vozHash: string;
  private readonly chave: string;
  private readonly vozId: string;
  private readonly modelo: string;
  private readonly ajustes = { stability: 0.5, similarity_boost: 0.75, style: 0.3, use_speaker_boost: true };

  constructor(env: Record<string, string | undefined> = process.env) {
    this.chave = exigir(env, "TTS_ELEVENLABS_API_KEY");
    this.vozId = exigir(env, "TTS_ELEVENLABS_VOZ_ID");
    this.modelo = env.TTS_ELEVENLABS_MODELO ?? "eleven_multilingual_v2";
    this.vozHash = `elevenlabs-${hashParametros({ v: this.vozId, m: this.modelo, a: this.ajustes })}`;
  }

  readonly descricao = () => `ElevenLabs (${this.modelo}, voz ${this.vozId})`;

  async sintetizar(texto: string, destino: string): Promise<void> {
    await baixarAudio(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(this.vozId)}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: { "xi-api-key": this.chave, "Content-Type": "application/json", Accept: "audio/mpeg" },
        body: JSON.stringify({ text: texto, model_id: this.modelo, language_code: "pt", voice_settings: this.ajustes }),
      },
      destino,
    );
  }
}
