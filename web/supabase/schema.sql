-- Schema do Noel Express (rode no SQL Editor do Supabase).
-- O site acessa só pelo servidor, com a service role key; o RLS fica ligado
-- e sem políticas públicas: ninguém lê nada direto do navegador.

create table if not exists pedidos (
  id              uuid primary key default gen_random_uuid(),
  codigo          text not null unique,
  nome            text not null,
  de              text,
  email           text not null,
  valor           numeric(10,2) not null,
  status          text not null check (status in
                    ('aguardando_pagamento','pago','gerando','pronto','erro','cancelado','estornado')),
  mp_payment_id   text unique,
  pix_copia_e_cola text,
  pix_qr_base64   text,
  video_path      text,
  render_segundos numeric(6,2),
  tentativas      int not null default 0,
  erro            text,
  sessao          text,
  origem          text,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  pago_em         timestamptz,
  pronto_em       timestamptz
);
create index if not exists pedidos_status_idx on pedidos (status);
create index if not exists pedidos_criado_idx on pedidos (criado_em desc);
create index if not exists pedidos_email_idx on pedidos (email);

create table if not exists eventos (
  id         bigint generated always as identity primary key,
  evento     text not null,
  codigo     text,
  sessao     text,
  origem     text,
  dados      jsonb,
  criado_em  timestamptz not null default now()
);
create index if not exists eventos_criado_idx on eventos (criado_em desc);
create index if not exists eventos_evento_idx on eventos (evento, criado_em desc);

alter table pedidos enable row level security;
alter table eventos enable row level security;

-- Projetos novos do Supabase não dão acesso automático a tabelas criadas por SQL:
-- o servidor (service_role) precisa destas permissões. O público (anon) não recebe nada.
grant usage on schema public to service_role;
grant select, insert, update, delete on table pedidos, eventos to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Bucket privado dos vídeos (links assinados, válidos por 7 dias)
insert into storage.buckets (id, name, public) values ('videos', 'videos', false)
on conflict (id) do nothing;

-- ---------------------------------------------------------- views do painel
-- (horário de Brasília)
create or replace view painel_vendas_por_dia as
select date_trunc('day', pago_em at time zone 'America/Sao_Paulo')::date as dia,
       count(*)                                   as vendas,
       sum(valor)                                 as receita,
       avg(extract(epoch from (pronto_em - pago_em)))::numeric(8,1) as segundos_ate_video
from pedidos
where pago_em is not null and status not in ('cancelado','estornado')
group by 1 order by 1 desc;

create or replace view painel_funil_por_dia as
select date_trunc('day', criado_em at time zone 'America/Sao_Paulo')::date as dia,
       count(distinct sessao) filter (where evento = 'visita')             as visitas,
       count(distinct sessao) filter (where evento = 'jogo_completo')      as jogaram,
       count(distinct codigo) filter (where evento = 'pix_gerado')         as pix_gerados,
       count(distinct codigo) filter (where evento = 'pagamento_aprovado') as pagos,
       count(distinct codigo) filter (where evento = 'video_pronto')       as videos_entregues,
       count(distinct codigo) filter (where evento = 'video_compartilhado') as compartilharam
from eventos group by 1 order by 1 desc;

create or replace view painel_origens as
select coalesce(nullif(origem, ''), '(direto)') as origem,
       count(*) filter (where pago_em is not null) as vendas,
       count(*)                                    as pedidos,
       coalesce(sum(valor) filter (where pago_em is not null), 0) as receita
from pedidos group by 1 order by vendas desc;

create or replace view painel_clientes as
select email,
       count(*) filter (where pago_em is not null)  as compras,
       coalesce(sum(valor) filter (where pago_em is not null), 0) as total_gasto,
       array_agg(distinct nome)                     as criancas,
       min(criado_em)                               as primeiro_pedido,
       max(criado_em)                               as ultimo_pedido
from pedidos group by email order by total_gasto desc;

grant select on painel_vendas_por_dia, painel_funil_por_dia, painel_origens, painel_clientes to service_role;
