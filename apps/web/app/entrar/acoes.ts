"use server";

import { redirect } from "next/navigation";
import { enviarCodigo, normalizarEmail, sair, verificarCodigo } from "@/lib/auth";

export type EstadoEntrar = { etapa: "email" | "codigo"; email: string; erro?: string; aviso?: string };

const destinoSeguro = (d: unknown) => (typeof d === "string" && /^\/meus-videos(\/[0-9a-f-]{36})?$/.test(d) ? d : "/meus-videos");

export async function acaoEntrar(anterior: EstadoEntrar, f: FormData): Promise<EstadoEntrar> {
  const intencao = String(f.get("intencao") ?? "");
  const email = normalizarEmail(String(f.get("email") ?? anterior.email ?? ""));

  if (intencao === "trocar_email") return { etapa: "email", email };

  if (intencao === "enviar" || intencao === "reenviar") {
    const r = await enviarCodigo(email);
    if (r.ok) return { etapa: "codigo", email, aviso: intencao === "reenviar" ? "Enviamos um código novo." : undefined };
    const erro =
      r.motivo === "email_invalido" ? "Confira o e-mail: parece que falta alguma coisa."
      : r.motivo === "aguarde" ? "Aguarde um minutinho antes de pedir outro código."
      : "Não conseguimos enviar agora. Tente de novo em instantes.";
    return { etapa: intencao === "reenviar" ? "codigo" : "email", email, erro };
  }

  const r = await verificarCodigo(email, String(f.get("codigo") ?? ""));
  if (!r.ok) {
    return {
      etapa: "codigo",
      email,
      erro: r.motivo === "codigo_invalido" ? "Código incorreto ou vencido. Confira o e-mail mais recente." : "Não conseguimos conferir agora. Tente de novo.",
    };
  }
  redirect(destinoSeguro(f.get("proximo")));
}

export async function acaoSair() {
  await sair();
  redirect("/entrar");
}
