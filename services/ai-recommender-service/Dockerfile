FROM python:3.12-slim-trixie@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016 AS builder

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/opt/hf-cache

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:${PATH}"

COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --index-url https://download.pytorch.org/whl/cpu "torch>=2.2.0,<2.7.0" && \
    pip install -r requirements.txt

RUN python -c "import torch; assert not torch.version.cuda, f'CUDA torch leaked: {torch.__version__}'; print('Verified CPU-only torch:', torch.__version__)"

FROM builder AS model
# The model and its Python implementation live in separate repositories.
ARG JINA_MODEL_REVISION=ab036b023d30b4d1138c4c3bfa9f0c445ab455d6
ARG JINA_CODE_REVISION=bd55a5ec8e6c0fb1d6c26efb4b6a4a74ce8a88d3
RUN python - <<'PY'
import os
import re
from pathlib import Path
from huggingface_hub import snapshot_download

def cache_snapshot(repo, revision, patterns):
    if not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError(f"{repo} requires an exact commit SHA")
    snapshot = Path(snapshot_download(repo, revision=revision, allow_patterns=patterns))
    refs = snapshot.parent.parent / "refs"
    refs.mkdir(exist_ok=True)
    (refs / "main").write_text(revision, encoding="ascii")

cache_snapshot("jinaai/xlm-roberta-flash-implementation", os.environ["JINA_CODE_REVISION"], ["*.py"])
cache_snapshot("jinaai/jina-embeddings-v3", os.environ["JINA_MODEL_REVISION"],
               ["*.json", "*.py", "*.txt", "*.model", "model.safetensors"])
PY

FROM model AS assets
COPY . .

# Ensure ./chroma_reviews_db is baked in; build if missing from context
RUN --network=none if [ ! -d "./chroma_reviews_db" ]; then \
    HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 python -m app.services.reviews_ingestion_service; fi


FROM python:3.12-slim-trixie@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016 AS runner

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/opt/hf-cache \
    HF_MODULES_CACHE=/home/app/.cache/huggingface/modules \
    PYTHONSAFEPATH=1 \
    PYTHONPATH=/opt/service \
    HF_HUB_OFFLINE=1 \
    TRANSFORMERS_OFFLINE=1 \
    PATH="/opt/venv/bin:${PATH}" \
    OMP_NUM_THREADS=1 \
    MKL_NUM_THREADS=1 \
    TOKENIZERS_PARALLELISM=false

RUN apt-get update && apt-get install -y --no-install-recommends \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && addgroup --gid 10001 app \
    && adduser --uid 10001 --gid 10001 --disabled-password --gecos "" app

WORKDIR /app

RUN install -d -o root -g app -m 1770 /app \
    && mkdir /opt/service && ln -s /app/app /opt/service/app
COPY --from=model /opt/venv /opt/venv
COPY --chown=0:0 --from=model /opt/hf-cache /opt/hf-cache
COPY app /app/app
# Ingestion updates JSON artifacts atomically and writes the Chroma volume.
COPY --chown=app:app --from=assets /app/*.json /app/
COPY --chown=app:app --from=assets /app/chroma_reviews_db /app/chroma_reviews_db

USER app

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=5 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')" || exit 1

CMD ["uvicorn", "app.api.app:app", "--app-dir", "/opt/service", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
