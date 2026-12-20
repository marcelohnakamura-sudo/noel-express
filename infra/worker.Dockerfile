# Imagem do worker de renderização: Node 22 + ffmpeg + TTS local (D-006).
# A mesma imagem serve aos dois modos:
#   - Cloud Run (produção, D-005): modo HTTP, padrão desta imagem (src/servidor-http.ts)
#   - laço contínuo (local/alternativa): docker run ... noel-worker node --import tsx src/index.ts
# Build a partir da raiz do repo (passo a passo em docs/deploy.md):
#   docker build -f infra/worker.Dockerfile -t noel-worker .
#
# D-006: nome fora do banco é gerado AQUI, com o Chatterbox Multilingual em CPU. Os pesos do
# modelo (~3,2 GB) vão EMBUTIDOS na imagem: nada é baixado do Hugging Face com cliente
# esperando, e a versão do modelo fica congelada na imagem (a mesma do banco de nomes).

# ---- Etapa 1: Python + torch CPU + Chatterbox + pesos -------------------------------------
FROM node:22-slim AS tts
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY scripts/tts-local/requirements-worker.txt /tmp/requirements-worker.txt
RUN python3 -m venv /opt/tts \
 && /opt/tts/bin/pip install --no-cache-dir torch==2.6.0 torchaudio==2.6.0 --index-url https://download.pytorch.org/whl/cpu \
 && /opt/tts/bin/pip install --no-cache-dir -r /tmp/requirements-worker.txt
# Revisão dos pesos no Hugging Face: use a MESMA do banco de nomes gerado no Mac (docs/deploy.md, 3.3).
ARG CHATTERBOX_REVISAO=5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18
RUN /opt/tts/bin/python -c "from huggingface_hub import snapshot_download as s; s('ResembleAI/chatterbox', revision='${CHATTERBOX_REVISAO}', local_dir='/opt/modelos/chatterbox', allow_patterns=['ve.pt','t3_mtl23ls_v2.safetensors','s3gen.pt','grapheme_mtl_merged_expanded_v1.json','conds.pt'])" \
 && echo "${CHATTERBOX_REVISAO}" > /opt/modelos/chatterbox/REVISAO

# ---- Etapa 2: imagem final ---------------------------------------------------------------
FROM node:22-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates python3 \
 && rm -rf /var/lib/apt/lists/*

COPY --from=tts /opt/tts /opt/tts
COPY --from=tts /opt/modelos /opt/modelos

RUN corepack enable
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/worker ./apps/worker
COPY scripts/tts-local ./scripts/tts-local
# Só a definição dos roteiros (JSON). Mídia (master, stems, trilha, referência da voz) fica no
# bucket do Supabase e é baixada e cacheada pela instância (o .dockerignore barra áudio e vídeo).
COPY assets ./assets

RUN pnpm install --frozen-lockfile --filter @noel/worker...

ENV NODE_ENV=production \
    STORAGE_PROVEDOR=supabase \
    CACHE_PASTA=/tmp/noel-cache \
    PORT=8080 \
    TTS_PROVEDOR=local \
    TTS_LOCAL_MOTOR=chatterbox \
    TTS_LOCAL_PYTHON=/opt/tts/bin/python \
    TTS_LOCAL_PESOS=/opt/modelos/chatterbox \
    TTS_LOCAL_PERSISTENTE=1 \
    TTS_LOCAL_DISPOSITIVO=cpu \
    TTS_LOCAL_CACHE_CONDS=/tmp/noel-cache/conds \
    HF_HUB_OFFLINE=1 \
    NUMBA_CACHE_DIR=/tmp/numba \
    MPLCONFIGDIR=/tmp/matplotlib
USER node
WORKDIR /app/apps/worker
# node direto (sem pnpm na frente) para o SIGTERM do Cloud Run chegar ao processo.
CMD ["node", "--import", "tsx", "src/servidor-http.ts"]
