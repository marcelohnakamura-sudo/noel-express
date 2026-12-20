-- D-007: escada de emergência quando a geração do nome falha (docs/PROPOSTAS.md, P-001).

-- Quando o pedido entrou em "erro" (conta o prazo de resgate), que tipo de vídeo foi entregue
-- e a escolha do cliente diante do vídeo genérico.
alter table pedidos
  add column erro_em          timestamptz,
  add column entrega          text not null default 'personalizada' check (entrega in ('personalizada', 'generica')),
  add column escolha_cliente  text check (escolha_cliente in ('reenvio', 'reembolso')),
  add column escolha_em       timestamptz;
create index pedidos_em_erro_idx on pedidos (erro_em) where status = 'erro';

-- Job do vídeo genérico (só frases genéricas do roteiro, sem nenhum nome).
alter table jobs_render add column generico boolean not null default false;

-- Fila de avisos (ao dono e ao cliente). Hoje saem no log do worker; o envio por e-mail
-- liga aqui quando o provedor for decidido (plano §5.7). enviado_em nulo = ainda não enviado.
create table avisos (
  id          bigserial primary key,
  pedido_id   uuid not null references pedidos(id),
  tipo        text not null check (tipo in (
                'dono_pedido_erro', 'cliente_video_generico', 'dono_escolha_cliente', 'cliente_video_com_nome')),
  detalhe     text,
  criado_em   timestamptz not null default now(),
  enviado_em  timestamptz
);
create index avisos_pendentes_idx on avisos (criado_em) where enviado_em is null;

alter table avisos enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on avisos from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on avisos from authenticated;
  end if;
end $$;
