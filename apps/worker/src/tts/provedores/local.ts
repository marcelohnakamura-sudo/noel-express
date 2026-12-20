/**
 * TTS LOCAL (D-003, D-004): chama scripts/tts-local/tts_local.py.
 * Motor padrão: chatterbox, que CLONA a voz da narração premium a partir de
 * TTS_LOCAL_REFERENCIA (referencia-voz.wav gerada por narracao:montar).
 * O vozHash inclui o hash do arquivo de referência: narração nova → voz nova → cache novo.
 * O modelo carrega uma vez por lote; use sintetizarLote para muitas frases.
 *
 * Modo PERSISTENTE (D-006, worker de produção: TTS_LOCAL_PERSISTENTE=1): o processo do modelo
 * sobe no primeiro nome novo e fica carregado enquanto a instância estiver viva; as frases
 * seguintes não pagam o carregamento. Uma frase por vez; tempo-limite por frase
 * (TTS_LOCAL_TEMPO_LIMITE_MS); se o processo travar ou morrer, é derrubado e sobe de novo na
 * próxima frase. É o MESMO script e os MESMOS parâmetros do banco de nomes (mesmo vozHash).
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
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
  private readonly motor: "chatterbox" | "kokoro" | "simulado";
  private readonly env: Record<string, string | undefined>;
  private readonly persistente: boolean;
  private readonly tempoLimiteMs: number;
  private processo: ProcessoMotor | null = null;
  private fila: Promise<unknown> = Promise.resolve();
  private readonly modelo: string;
  /** Parâmetros que mudam a voz (entram no vozHash), na ordem em que vão para o script. */
  private readonly parametros: [string, string][];
  readonly referencia: string | null;
  readonly referenciaHash: string | null;

  constructor(env: Record<string, string | undefined> = process.env) {
    this.env = env;
    this.python = env.TTS_LOCAL_PYTHON ?? "python3";
    this.persistente = env.TTS_LOCAL_PERSISTENTE === "1";
    this.tempoLimiteMs = Number(env.TTS_LOCAL_TEMPO_LIMITE_MS ?? 300_000);
    const motor = env.TTS_LOCAL_MOTOR ?? "chatterbox";
    // "simulado": tom no lugar da voz, para testar protocolo e processo sem modelo instalado.
    if (motor !== "chatterbox" && motor !== "kokoro" && motor !== "simulado")
      throw new Error(`TTS_LOCAL_MOTOR desconhecido: ${motor} (chatterbox, kokoro ou simulado)`);
    this.motor = motor;
    // Trocar de modelo (ou de versão) muda a voz: tem que mudar a chave do cache.
    this.modelo = env.TTS_LOCAL_MODELO ?? { chatterbox: "chatterbox-mtl-0.1.7", kokoro: "kokoro-82m-v1.0", simulado: "simulado-v1" }[motor];
    if (motor === "chatterbox" || motor === "simulado") {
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
    this.motor !== "kokoro"
      ? `Local (${this.modelo}, clonando ${this.referencia ?? "SEM REFERÊNCIA"}${this.referenciaHash ? ` #${this.referenciaHash}` : ""})`
      : `Local (${this.modelo}, ${this.parametros.map(([k, v]) => `${k.slice(2)} ${v}`).join(", ")})`;

  private script() {
    return join(raizDoRepo(), "scripts/tts-local/tts_local.py");
  }

  /** Argumentos que NÃO mudam a voz (onde estão os pesos, núcleos, cache): fora do vozHash. */
  private args(extra: string[] = []) {
    const e = this.env;
    const ref = this.referencia ? ["--referencia", this.referencia] : [];
    const opcionais: [string, string | undefined][] = [
      ["--dispositivo", e.TTS_LOCAL_DISPOSITIVO],
      ["--pesos", e.TTS_LOCAL_PESOS],
      ["--threads", e.TTS_LOCAL_THREADS],
      ["--cache-conds", e.TTS_LOCAL_CACHE_CONDS],
    ];
    const extras = opcionais.flatMap(([k, v]) => (v ? [k, v] : []));
    return [this.script(), "--motor", this.motor, ...ref, ...extras, ...this.parametros.flat(), ...extra];
  }

  /** Problema de configuração que impede gerar (sem rodar nada); null se ok. */
  problemaDeConfiguracao(): string | null {
    if (this.motor === "kokoro") return null;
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
    if (!this.persistente) {
      const [r] = await this.sintetizarLote([{ texto, destino }]);
      if (!r?.ok) throw new Error(`TTS local: ${r?.erro ?? "sem resposta"}`);
      return;
    }
    // Uma frase por vez no processo carregado (o modelo usa todos os núcleos).
    const vez = this.fila.then(async () => {
      const problema = this.problemaDeConfiguracao();
      if (problema) throw new Error(`TTS local: ${problema}`);
      if (!this.processo?.vivo) this.processo = new ProcessoMotor(this.python, this.args());
      const r = await this.processo.frase(texto, destino, this.tempoLimiteMs);
      if (!r.ok) throw new Error(`TTS local: ${r.erro ?? "sem resposta"}`);
    });
    this.fila = vez.catch(() => {});
    return vez;
  }

  /** PID do processo persistente (testes e diagnóstico). */
  get pidPersistente(): number | null {
    return this.processo?.vivo ? (this.processo.pid ?? null) : null;
  }

  encerrar(): void {
    this.processo?.matar("encerrado");
    this.processo = null;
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

/** Processo Python do modelo, mantido vivo entre frases (protocolo: uma linha JSON por frase). */
class ProcessoMotor {
  private readonly p: ChildProcessWithoutNullStreams;
  private pendente: { resolve: (r: { ok: boolean; erro?: string }) => void; reject: (e: Error) => void; timer: NodeJS.Timeout } | null = null;
  private stderr = "";
  vivo = true;

  constructor(python: string, args: string[]) {
    this.p = spawn(python, args, { stdio: ["pipe", "pipe", "pipe"] });
    this.p.stderr.on("data", (d) => (this.stderr = (this.stderr + d).slice(-2000)));
    createInterface({ input: this.p.stdout }).on("line", (l) => {
      let r: { ok?: boolean; erro?: string };
      try {
        r = JSON.parse(l);
      } catch {
        return; // log do motor
      }
      if (typeof r.ok !== "boolean" || !this.pendente) return;
      const { resolve, timer } = this.pendente;
      clearTimeout(timer);
      this.pendente = null;
      resolve({ ok: r.ok, erro: r.erro });
    });
    const morreu = (motivo: string) => {
      this.vivo = false;
      this.pendente?.reject(new Error(`TTS local: processo do modelo ${motivo}: ${this.stderr.slice(-500)}`));
      if (this.pendente) clearTimeout(this.pendente.timer);
      this.pendente = null;
    };
    this.p.on("error", (e) => morreu(`não iniciou (${e.message})`));
    this.p.on("close", (c, sinal) => morreu(`terminou (código ${c ?? sinal})`));
  }

  get pid() {
    return this.p.pid;
  }

  frase(texto: string, saida: string, tempoLimiteMs: number): Promise<{ ok: boolean; erro?: string }> {
    if (!this.vivo) return Promise.reject(new Error("TTS local: processo do modelo não está vivo"));
    return new Promise((resolve, reject) => {
      // O tempo-limite cobre a primeira frase, que também carrega o modelo e prepara a referência.
      const timer = setTimeout(() => this.matar(`passou de ${tempoLimiteMs} ms`), tempoLimiteMs);
      this.pendente = { resolve, reject, timer };
      this.p.stdin.write(`${JSON.stringify({ texto, saida })}\n`);
    });
  }

  matar(motivo: string) {
    if (!this.vivo) return;
    const pend = this.pendente;
    this.vivo = false;
    this.pendente = null;
    if (pend) {
      clearTimeout(pend.timer);
      pend.reject(new Error(`TTS local: processo do modelo derrubado (${motivo})`));
    }
    this.p.kill("SIGKILL");
  }
}
