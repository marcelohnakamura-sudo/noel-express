/**
 * Leitura do roteiro segmentado da narração (assets/roteiro-<v>/narracao.json) e dos
 * arquivos entregues pelo Magnific (D-004). Usado por narracao:montar e teste-emenda.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { arquivoControle, problemasDaNarracao, type FalaNarracao, type Narracao, type Roteiro } from "@noel/core";
import { raizDoRepo } from "./storage";

export const EXTENSOES_AUDIO = [".wav", ".mp3", ".m4a", ".flac", ".ogg", ".aac"];

export function pastaDoRoteiro(versao: string): string {
  return join(raizDoRepo(), "assets", `roteiro-${versao}`);
}

/** Pasta padrão onde a equipe deixa os áudios baixados do Magnific (fora do git: *.wav/*.mp3 são ignorados). */
export function pastaPadraoDaNarracao(versao: string): string {
  return join(pastaDoRoteiro(versao), "narracao");
}

/** Lê o roteiro sem exigir que esteja completo (a narração chega antes das cenas). */
export async function lerRoteiroBruto(versao: string): Promise<Roteiro> {
  return JSON.parse(await readFile(join(pastaDoRoteiro(versao), "roteiro.json"), "utf8")) as Roteiro;
}

export async function carregarNarracao(versao: string): Promise<{ narracao: Narracao; roteiro: Roteiro }> {
  const narracao = JSON.parse(await readFile(join(pastaDoRoteiro(versao), "narracao.json"), "utf8")) as Narracao;
  const roteiro = await lerRoteiroBruto(versao);
  const problemas = problemasDaNarracao(narracao, roteiro.slots.map((s) => s.id));
  if (problemas.length) throw new Error(`narracao.json (${versao}) com problemas:\n- ${problemas.join("\n- ")}`);
  return { narracao, roteiro };
}

export function falas(n: Narracao): FalaNarracao[] {
  return n.sequencia.filter((i): i is FalaNarracao => i.tipo === "fala");
}

/** Mapa "nome-sem-extensão" → caminho, para os áudios de uma pasta. */
export async function audiosDaPasta(pasta: string): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  const nomes = await readdir(pasta).catch(() => [] as string[]);
  for (const nome of nomes.sort()) {
    const ext = EXTENSOES_AUDIO.find((e) => nome.toLowerCase().endsWith(e));
    if (!ext) continue;
    const base = nome.slice(0, -ext.length);
    // WAV ganha de MP3 se os dois existirem (ordem de EXTENSOES_AUDIO)
    const atual = mapa.get(base);
    if (!atual || EXTENSOES_AUDIO.indexOf(ext) < EXTENSOES_AUDIO.indexOf(atual.slice(atual.lastIndexOf(".")))) {
      mapa.set(base, join(pasta, nome));
    }
  }
  return mapa;
}

/** Texto sem as marcações de interpretação ([laughs] etc.): o que de fato é falado. */
export function textoFalado(texto: string): string {
  return texto.replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim();
}

export interface ItemDeGeracao {
  arquivo: string;
  texto: string;
  tipo: "fala" | "controle-frase" | "controle-continua";
  nota?: string;
}

/**
 * Tudo o que precisa ser gerado no Magnific, com o nome de arquivo esperado:
 * as falas da narração e os controles do teste cego de emenda.
 */
export function listaDeGeracao(n: Narracao, r: Roteiro): ItemDeGeracao[] {
  const itens: ItemDeGeracao[] = falas(n).map((f) => ({
    arquivo: f.id,
    texto: f.texto,
    tipo: "fala",
    nota: [f.labios ? "lábios (Seedance sincroniza a este áudio)" : "", f.referencia ? "referência da clonagem" : "", f.nota ?? ""]
      .filter(Boolean)
      .join(" · ") || undefined,
  }));
  const porId = new Map(falas(n).map((f) => [f.id, f]));
  for (const t of n.testeEmenda.trechos) {
    const slot = r.slots.find((s) => s.id === t.slot)!;
    for (const nome of n.testeEmenda.nomes) {
      const frase = slot.modelo.replaceAll(`{${slot.campo}}`, nome);
      itens.push({ arquivo: arquivoControle("frase", t.id, nome), texto: frase, tipo: "controle-frase" });
      const continua = [porId.get(t.antes)!.texto, frase, porId.get(t.depois)!.texto].join(" ");
      itens.push({ arquivo: arquivoControle("continua", t.id, nome), texto: continua, tipo: "controle-continua" });
    }
  }
  return itens;
}
