/**
 * Lista de nomes para o banco inicial (E2b): um nome por linha, "#" inicia comentário.
 * Cada nome passa pela MESMA validação e normalização do formulário (@noel/core), para
 * que a chave do cache bata com a dos pedidos.
 */
import { validarNomeCrianca, validarPresenteador, MENSAGEM_NOME, type NomeNormalizado } from "@noel/core";

export interface ListaLida {
  nomes: NomeNormalizado[];
  recusados: { linha: number; entrada: string; motivo: string }[];
  repetidos: { linha: number; entrada: string }[];
  linhasLidas: number;
}

export function lerListaDeNomes(conteudo: string, campo: "nome" | "presenteador" = "nome"): ListaLida {
  const validar = campo === "nome" ? validarNomeCrianca : validarPresenteador;
  const r: ListaLida = { nomes: [], recusados: [], repetidos: [], linhasLidas: 0 };
  const vistos = new Set<string>();
  conteudo.split(/\r?\n/).forEach((bruta, i) => {
    const entrada = bruta.replace(/#.*$/, "").trim();
    if (!entrada) return;
    r.linhasLidas++;
    const v = validar(entrada);
    if (!v.ok) {
      r.recusados.push({ linha: i + 1, entrada, motivo: `${v.motivo}: ${MENSAGEM_NOME[v.motivo]}` });
      return;
    }
    if (vistos.has(v.nome.chave)) {
      r.repetidos.push({ linha: i + 1, entrada });
      return;
    }
    vistos.add(v.nome.chave);
    r.nomes.push(v.nome);
  });
  return r;
}
