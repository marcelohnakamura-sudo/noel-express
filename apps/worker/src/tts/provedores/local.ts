/**
 * TTS LOCAL (D-003, D-004): chama scripts/tts-local/tts_local.py.
 * Motor padrão: chatterbox, que CLONA a voz da narração premium a partir de
 * TTS_LOCAL_REFERENCIA (referencia-voz.wav gerada por narracao:montar).
 * O vozHash inclui o hash do arquivo de referência: narração nova → voz nova → cache novo.
 * O modelo carrega uma vez por lote; use sintetizarLote para muitas frases.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { createInterface } from "node:readline";
import type { ItemLote, ProvedorTTS } from "../index";
import { raizDoRepo } from "../../storage";
import { hashParametros } from "./comum";

export class TTSLocal implements ProvedorTTS {
  readonly vozHash: string;
  private readonly python: string;
  private readonly motor: "chatterbox" | "kokoro";
  private readonly modelo: string;
  /** Parâmetros que mudam a voz (entram no vozHash), na ordem em que vão para o script. */
  private readonly parametros: [string, string][];
  readonly referencia: string | null;
  readonly referenciaHash: string | null;

  constructor(env: Record<string, string | undefined> = process.env) {
    this.python = env.TTS_LOCAL_PYTHON ?? "python3";
    const motor = env.TTS_LOCAL_MOTOR ?? "chatterbox";
    if (motor !== "chatterbox" && motor !== "kokoro") throw new Error(`TTS_LOCAL_MOTOR desconhecido: ${motor} (chatterbox ou kokoro)`);
    this.motor = motor;
    // Trocar de modelo (ou de versão) muda a voz: tem que mudar a chave do cache.
    this.modelo = env.TTS_LOCAL_MODELO ?? (motor === "chatterbox" ? "chatterbox-mtl-0.1.7" : "kokoro-82m-v1.0");
    if (motor === "chatterbox") {
      this.parametros = [
        ["--exagero", env.TTS_LOCAL_EXAGERO ?? "0.5"],
        ["--cfg", env.TTS_LOCAL_CFG ?? "0.5"],
        ["--temperatura", env.TTS_LOCAL_TEMPERATURA ?? "0.8"],
        ["--semente", env.TTS_LOCAL_SEMENTE ?? "2026"],
      ];
      const ref = env.TTS_LOCAL_REFERENCIA;
      this.referencia = ref ? (isAbsolute(ref) ? ref : join(raizDoRepo(), ref)) : null;
      this.referenciaHash =
        this.referencia && existsSync(this.referencia)
          ? createHash("sha256").update(readFileSync(this.referencia)).digest("hex").slice(0, 16)
          : null;
    } else {
      this.parametros = [
        ["--voz", env.TTS_LOCAL_VOZ ?? "pm_santa"],
        ["--velocidade", env.TTS_LOCAL_VELOCIDADE ?? "0.95"],
      ];
      this.referencia = null;
      this.referenciaHash = null;
    }
    this.vozHash = `local-${hashParametros({ m: this.modelo, p: this.parametros, r: this.referenciaHash })}`;
  }

  readonly descricao = () =>
    this.motor === "chatterbox"
      ? `Local (${this.modelo}, clonando ${this.referencia ?? "SEM REFERÊNCIA"}${this.referenciaHash ? ` #${this.referenciaHash}` : ""})`
      : `Local (${this.modelo}, ${this.parametros.map(([k, v]) => `${k.slice(2)} ${v}`).join(", ")})`;

  private script() {
    return join(raizDoRepo(), "scripts/tts-local/tts_local.py");
  }

  private args(extra: string[] = []) {
    const ref = this.referencia ? ["--referencia", this.referencia] : [];
    const disp = process.env.TTS_LOCAL_DISPOSITIVO ? ["--dispositivo", process.env.TTS_LOCAL_DISPOSITIVO] : [];
    return [this.script(), "--motor", this.motor, ...ref, ...disp, ...this.parametros.flat(), ...extra];
  }

  /** Problema de configuração que impede gerar (sem rodar nada); null se ok. */
  problemaDeConfiguracao(): string | null {
    if (this.motor !== "chatterbox") return null;
    if (!this.referencia) return "TTS_LOCAL_REFERENCIA não definida (a voz a clonar: referencia-voz.wav do narracao:montar)";
    if (!this.referenciaHash) return `referência não encontrada: ${this.referencia}`;
    return null;
  }

  /** Confere se Python + motor estão instalados (sem gerar nada). */
  async disponivel(): Promise<{ ok: boolean; detalhe: string }> {
    const problema = this.problemaDeConfiguracao();
    if (problema) return { ok: false, detalhe: problema };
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
    const problema = this.problemaDeConfiguracao();
    if (problema) throw new Error(`TTS local: ${problema}`);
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
