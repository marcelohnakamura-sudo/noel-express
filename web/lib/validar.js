const NOME = /^\p{L}+(?:[ '\-]\p{L}+)*$/u;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

export const limpar = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
export const nomeValido = (s) => s.length >= 1 && s.length <= 30 && NOME.test(s);
export const emailValido = (s) => s.length <= 254 && EMAIL.test(s);

export function validarPedido(corpo) {
  const nome = limpar(corpo?.nome);
  const de = limpar(corpo?.de);
  const email = limpar(corpo?.email).toLowerCase();
  const erros = {};
  if (!nomeValido(nome)) erros.nome = "Use só letras, até 30.";
  if (de && !nomeValido(de)) erros.de = "Use só letras, até 30.";
  if (!emailValido(email)) erros.email = "E-mail inválido.";
  return { ok: !Object.keys(erros).length, erros, dados: { nome, de: de || null, email } };
}

export function novoCodigo() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const r = crypto.getRandomValues(new Uint8Array(8));
  return "NOEL" + Array.from(r, (b) => abc[b % abc.length]).join("");
}
