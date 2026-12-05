FROM python:3.12-slim AS builder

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

# Pre-download and cache jinaai/jina-embeddings-v3 (pass JINA_MODEL_REVISION build-arg to pin exact commit SHA)
ARG JINA_MODEL_REVISION=""
RUN python -c "import os; from sentence_transformers import SentenceTransformer; rev = os.getenv('JINA_MODEL_REVISION') or None; SentenceTransformer('jinaai/jina-embeddings-v3', trust_remote_code=True, truncate_dim=512, revision=rev)"

COPY . .

# Ensure ./chroma_reviews_db is baked in; build if missing from context
RUN if [ ! -d "./chroma_reviews_db" ]; then python -m app.services.reviews_ingestion_service; fi


FROM python:3.12-slim AS runner

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/opt/hf-cache \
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

COPY --from=builder /opt/venv /opt/venv
COPY --chown=app:app --from=builder /opt/hf-cache /opt/hf-cache
COPY --chown=app:app --from=builder /app ./

USER app

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=5 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')" || exit 1

CMD ["uvicorn", "app.api.app:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
