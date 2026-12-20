import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { problemasDoRoteiro, type Roteiro } from "@noel/core";
import { raizDoRepo } from "./storage";

/** Lê e valida assets/roteiro-<versão>/roteiro.json. Lança erro com todos os problemas. */
export async function carregarRoteiro(versao: string): Promise<Roteiro> {
  const arquivo = join(raizDoRepo(), "assets", `roteiro-${versao}`, "roteiro.json");
  const dados: unknown = JSON.parse(await readFile(arquivo, "utf8"));
  const problemas = problemasDoRoteiro(dados);
  if (problemas.length) throw new Error(`roteiro ${versao} incompleto:\n- ${problemas.join("\n- ")}`);
  return dados as Roteiro;
}
