-- Esquema inicial (ver docs/plano-de-trabalho.md, "Modelo de dados inicial").
-- Rascunho do esqueleto: revisar na etapa E4/E5 antes de aplicar em produção.

create table clientes (
  id          uuid primary key default gen_random_uuid(),
  email       text not null unique,
  criado_em   timestamptz not null default now()
);

create type status_pedido as enum (
  'aguardando_pagamento', 'pago', 'na_fila', 'renderizando', 'pronto', 'erro', 'expirado'
);

create table pedidos (
  id                  uuid primary key default gen_random_uuid(),
  cliente_id          uuid not null references clientes(id),
  nome_crianca        text not null,
  nome_crianca_chave  text not null,
  presenteador        text,
  roteiro_versao      text not null,
  status              status_pedido not null default 'aguardando_pagamento',
  valor_centavos      integer not null,
  pix_txid            text unique,
  pago_em             timestamptz,
  video_caminho       text,
  erro_motivo         text,
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now()
);
create index pedidos_cliente_idx on pedidos (cliente_id);
create index pedidos_status_idx on pedidos (status);

-- Fila de renderização: o worker pega jobs com FOR UPDATE SKIP LOCKED.
create table jobs_render (
  id                    bigserial primary key,
  pedido_id             uuid not null references pedidos(id),
  tentativas            integer not null default 0,
  proxima_tentativa_em  timestamptz not null default now(),
  travado_por           text,
  travado_em            timestamptz,
  ultimo_erro           text,
  concluido_em          timestamptz,
  criado_em             timestamptz not null default now()
);
create index jobs_render_pendentes_idx on jobs_render (proxima_tentativa_em) where concluido_em is null;

-- Idempotência do webhook Pix: o mesmo evento nunca é processado duas vezes.
create table eventos_pagamento (
  id           bigserial primary key,
  provedor     text not null,
  id_externo   text not null,
  payload      jsonb not null,
  recebido_em  timestamptz not null default now(),
  unique (provedor, id_externo)
);

create table tts_cache (
  chave           text primary key,
  voz_hash        text not null,
  roteiro_versao  text not null,
  slot_id         text not null,
  texto           text not null,
  pronuncia       text,
  caminho         text not null,
  status          text not null default 'gerado' check (status in ('gerado', 'revisado', 'rejeitado')),
  origem          text not null check (origem in ('pre_aquecido', 'sob_demanda')),
  criado_em       timestamptz not null default now()
);

create table pronuncias (
  nome_chave        text primary key,
  grafia_fonetica   text not null,
  atualizado_em     timestamptz not null default now()
);

create table codigos_acesso (
  id           bigserial primary key,
  email        text not null,
  codigo_hash  text not null,
  expira_em    timestamptz not null,
  usado_em     timestamptz
);
create index codigos_acesso_email_idx on codigos_acesso (email);
