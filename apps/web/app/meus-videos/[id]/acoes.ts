"use server";

import { redirect } from "next/navigation";
import { registrarEscolhaCliente } from "@noel/db";
import { emailDaSessao } from "@/lib/auth";
import { db } from "@/lib/servidor";

/**
 * D-007: o cliente que recebeu o vídeo genérico escolhe entre o reenvio com o nome e o reembolso.
 * Só o dono do e-mail da sessão, uma vez só (o banco confere). Gera aviso ao dono.
 */
export async function acaoEscolha(f: FormData) {
  const id = String(f.get("id") ?? "");
  const escolha = String(f.get("escolha") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/meus-videos");
  const email = await emailDaSessao();
  if (!email) redirect(`/entrar?proximo=/meus-videos/${id}`);
  if (escolha === "reenvio" || escolha === "reembolso") {
    const ok = await registrarEscolhaCliente(db(), { pedidoId: id, email, escolha });
    // Sem nome nem e-mail no log (LGPD): só ids.
    if (ok) console.log(JSON.stringify({ t: new Date().toISOString(), msg: "aviso:dono_escolha_cliente", pedido: id, escolha }));
  }
  redirect(`/meus-videos/${id}`);
}
