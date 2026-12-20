-- E5: dados da cobrança Pix no pedido, métricas do render e trava de um job aberto por pedido.

alter table pedidos
  add column pix_provedor       text,
  add column pix_copia_e_cola   text,
  add column pix_qr_base64      text,
  add column pix_url_instrucoes text,
  add column pix_expira_em      timestamptz,
  add column pix_consultado_em  timestamptz,
  add column video_duracao_ms   integer,
  add column render_tempo_ms    integer;

-- pix_txid passa a ser único por provedor (o mesmo id pode existir em provedores diferentes).
alter table pedidos drop constraint pedidos_pix_txid_key;
create unique index pedidos_pix_idx on pedidos (pix_provedor, pix_txid) where pix_txid is not null;

-- Nunca dois jobs abertos para o mesmo pedido.
create unique index jobs_render_um_aberto_idx on jobs_render (pedido_id) where concluido_em is null;

-- eventos_pagamento: id_externo = id da NOTIFICAÇÃO (deduplicação); guarda também o id do pagamento.
alter table eventos_pagamento
  add column id_pagamento text,
  add column resultado    text;
