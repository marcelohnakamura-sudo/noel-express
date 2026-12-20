/**
 * Renova a sessão do Supabase Auth (tokens em cookie) antes das páginas da área do cliente.
 * Só age com AUTH_PROVEDOR=supabase. Convenção do Next 16: proxy.ts (antigo middleware.ts).
 */
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (process.env.AUTH_PROVEDOR !== "supabase" || !url || !chave) return res;
  const supabase = createServerClient(url, chave, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (lista) => {
        for (const { name, value } of lista) req.cookies.set(name, value);
        res = NextResponse.next({ request: req });
        for (const { name, value, options } of lista) res.cookies.set(name, value, options);
      },
    },
  });
  await supabase.auth.getUser();
  return res;
}

export const config = { matcher: ["/meus-videos/:path*", "/entrar", "/api/videos/:path*"] };
