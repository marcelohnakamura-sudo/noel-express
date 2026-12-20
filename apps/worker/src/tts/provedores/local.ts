/**
 * TTS LOCAL (D-003): chama scripts/tts-local/tts_local.py (Kokoro por padrão).
 * O modelo carrega uma vez por lote; use sintetizarLote para muitas frases.
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { ItemLote, ProvedorTTS } from "../index";
import { raizDoRepo } from "../../storage";
import { hashParametros } from "./comum";

export class TTSLocal implements ProvedorTTS {
  readonly vozHash: string;
  private readonly python: string;
  private readonly voz: string;
  private readonly velocidade: string;
  private readonly modelo: string;

  constructor(env: Record<string, string | undefined> = process.env) {
    this.python = env.TTS_LOCAL_PYTHON ?? "python3";
    this.voz = env.TTS_LOCAL_VOZ ?? "pm_santa";
    this.velocidade = env.TTS_LOCAL_VELOCIDADE ?? "0.95";
    // Trocar de modelo (ou de versão) muda a voz: tem que mudar a chave do cache.
    this.modelo = env.TTS_LOCAL_MODELO ?? "kokoro-82m-v1.0";
    this.vozHash = `local-${hashParametros({ m: this.modelo, v: this.voz, s: this.velocidade })}`;
  }

  readonly descricao = () => `Local (${this.modelo}, voz ${this.voz}, velocidade ${this.velocidade})`;

  private script() {
    return join(raizDoRepo(), "scripts/tts-local/tts_local.py");
  }

  private args(extra: string[] = []) {
    return [this.script(), "--voz", this.voz, "--velocidade", this.velocidade, ...extra];
  }

  /** Confere se Python + motor estão instalados (sem gerar nada). */
  async disponivel(): Promise<{ ok: boolean; detalhe: string }> {
    return new Promise((resolve) => {
      const p = spawn(this.python, this.args(["--verificar"]), { stdio: ["ignore", "pipe", "pipe"] });
      let out = "";
      p.stdout.on("data", (d) => (out += d));
      p.on("error", (e) => resolve({ ok: false, detalhe: `não achei ${this.python}: ${e.message}` }));
      p.on("close", (c) => resolve({ ok: c === 0, detalhe: out.trim() || `saiu com código ${c}` }));
    });
  }

  async sintetizar(texto: string, destino: string): Promise<void> {
    const [r] = await this.sintetizarLote([{ texto, destino }]);
    if (!r?.ok) throw new Error(`TTS local: ${r?.erro ?? "sem resposta"}`);
  }

  /** Um processo, um carregamento do modelo, N frases. Falhas individuais não derrubam o lote. */
  async sintetizarLote(itens: ItemLote[], aoConcluir?: (i: number, ok: boolean) => void): Promise<{ ok: boolean; erro?: string }[]> {
    const p = spawn(this.python, this.args(), { stdio: ["pipe", "pipe", "pipe"] });
    let stderr = "";
    p.stderr.on("data", (d) => (stderr = (stderr + d).slice(-2000)));
    const resultados: { ok: boolean; erro?: string }[] = [];
    const linhas = createInterface({ input: p.stdout });
    const fim = new Promise<void>((resolve, reject) => {
      p.on("error", reject);
      p.on("close", (c) => (c === 0 || resultados.length === itens.length ? resolve() : reject(new Error(`TTS local saiu com código ${c}: ${stderr}`))));
    });
    linhas.on("line", (l) => {
      try {
        const r = JSON.parse(l) as { ok: boolean; erro?: string };
        aoConcluir?.(resultados.length, r.ok);
        resultados.push(r);
      } catch {
        /* linha de log do motor: ignora */
      }
    });
    for (const it of itens) p.stdin.write(`${JSON.stringify({ texto: it.texto, saida: it.destino })}\n`);
    p.stdin.end();
    await fim;
    return itens.map((_, i) => resultados[i] ?? { ok: false, erro: "sem resposta do motor" });
  }
}
