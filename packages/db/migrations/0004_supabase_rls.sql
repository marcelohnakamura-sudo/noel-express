-- D-005: Supabase (Auth, Postgres, Storage).
-- 1) O código de acesso do cliente passa a ser do Supabase Auth: a tabela própria sai.
drop table if exists codigos_acesso;
create index if not exists clientes_email_lower_idx on clientes (lower(email));

-- 2) RLS em TODAS as tabelas. No Supabase, o schema public é exposto pela API (papéis anon e
--    authenticated); sem RLS, os dados ficariam abertos. O servidor (site e worker) conecta como
--    dono das tabelas e não é afetado pelo RLS: ele sempre filtra pelo e-mail da sessão.
alter table clientes          enable row level security;
alter table pedidos           enable row level security;
alter table jobs_render       enable row level security;
alter table eventos_pagamento enable row level security;
alter table tts_cache         enable row level security;
alter table pronuncias        enable row level security;
alter table migracoes         enable row level security;

-- 3) Só no Supabase (os papéis e auth.jwt() não existem no Postgres local dos testes):
--    - o anônimo não lê nada;
--    - o cliente logado lê só o próprio cadastro e os próprios pedidos (pelo e-mail do token).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on clientes, pedidos, jobs_render, eventos_pagamento, tts_cache, pronuncias, migracoes from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated')
     and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'auth' and p.proname = 'jwt') then
    revoke all on jobs_render, eventos_pagamento, tts_cache, pronuncias, migracoes from authenticated;
    execute $p$
      create policy clientes_o_proprio on clientes for select to authenticated
      using (lower(email) = lower(auth.jwt() ->> 'email'))
    $p$;
    execute $p$
      create policy pedidos_do_proprio_cliente on pedidos for select to authenticated
      using (cliente_id in (select id from clientes where lower(email) = lower(auth.jwt() ->> 'email')))
    $p$;
  end if;
end $$;
