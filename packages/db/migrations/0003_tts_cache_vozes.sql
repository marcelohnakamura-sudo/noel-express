-- D-003: o cache guarda de qual nome/campo veio cada áudio, para relatórios,
-- revisão no painel e para saber quantos nomes cada voz já tem.
alter table tts_cache
  add column campo      text,
  add column nome_chave text;

create index tts_cache_voz_idx on tts_cache (voz_hash, roteiro_versao, slot_id);
create index tts_cache_nome_idx on tts_cache (nome_chave);
