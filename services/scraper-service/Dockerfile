FROM ubuntu:24.04@sha256:168a88cc61bdd95c8f871e3903d4e0a525e340c2b28a70dadd6d1503ecc7c391 AS base

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates python3 \
    && rm -rf /var/lib/apt/lists/*

FROM base AS builder

RUN apt-get update && apt-get install -y --no-install-recommends python3-venv \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/venv

WORKDIR /app

COPY requirements.txt .

RUN --mount=type=cache,target=/root/.cache/pip \
    /opt/venv/bin/pip install --no-compile -r requirements.txt

# Lapick only uses yt-dlp for YouTube. Keep the credential-bearing Shahid
# extractor out of the runtime venv and remove its eager and lazy registrations.
RUN extractors=/opt/venv/lib/python3.12/site-packages/yt_dlp/extractor \
    && sed -i -e '/^from \.shahid import ($/,/^)$/d' -e '/^from \.shahid import /d' "$extractors/_extractors.py" \
    && sed -i -e "s/'ShahidIE': ShahidIE, //g" -e "s/'ShahidShowIE': ShahidShowIE, //g" "$extractors/lazy_extractors.py" \
    && rm -f "$extractors/shahid.py"

FROM base AS runner

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:${PATH}" \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    PYTHONSAFEPATH=1 \
    PYTHONPATH=/opt/service

RUN groupadd --gid 10001 app \
    && useradd --uid 10001 --gid 10001 --create-home app

WORKDIR /app

COPY --from=builder /opt/venv /opt/venv

# Keep Chromium and its headless shell in a layer independent of the source.
RUN patchright install --with-deps chromium \
    && chmod -R a+rX /ms-playwright \
    && rm -rf /var/lib/apt/lists/*

# CLI outputs use the working directory. The sticky bit protects the root-owned
# package, and the import path contains only the trusted package link.
RUN install -d -o root -g app -m 1770 /app \
    && install -d -o app -g app "/app/scraping results" /app/quarantine /app/raw_scrapes \
    && mkdir /opt/service && ln -s /app/app /opt/service/app
COPY app /app/app

USER app

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')" || exit 1

CMD ["uvicorn", "app.main:app", "--app-dir", "/opt/service", "--host", "0.0.0.0", "--port", "8000"]
