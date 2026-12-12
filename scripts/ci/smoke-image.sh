#!/usr/bin/env bash
set -euo pipefail

service=$1
image=$2
isolated=(--network none --cap-drop ALL --security-opt no-new-privileges)

start_container() {
  container=$(docker run -d "${isolated[@]}" "$@" "$image")
  trap 'docker rm -f "$container" >/dev/null' EXIT
}

wait_for_http() {
  for attempt in {1..30}; do
    if probe_output=$(docker exec "$container" "$@" 2>&1); then
      return
    fi
    if [[ $(docker inspect --format '{{.State.Running}}' "$container") != true ]]; then
      break
    fi
    sleep 2
  done
  printf '%s\n' "$probe_output" >&2
  docker logs "$container"
  return 1
}

case "$service" in
  scraper-service|frontend|notifications-service)
    start_container
    for attempt in {1..30}; do
      status=$(docker inspect --format '{{.State.Status}} {{.State.Health.Status}}' "$container")
      if [[ "$status" == "running healthy" ]]; then
        break
      fi
      if [[ "$status" == exited* || "$status" == *unhealthy || "$attempt" == 30 ]]; then
        docker logs "$container"
        exit 1
      fi
      sleep 2
    done
    if [[ "$service" == frontend ]]; then
      docker exec "$container" wget -qO /dev/null http://127.0.0.1:3000/
    elif [[ "$service" == scraper-service ]]; then
      docker exec -i "$container" python - <<'PY'
from patchright.sync_api import sync_playwright

with sync_playwright() as playwright, playwright.chromium.launch(channel="chromium") as browser:
    page = browser.new_page()
    page.set_content("<h1>Scraper fixture</h1>")
    assert page.locator("h1").inner_text() == "Scraper fixture"
PY
    fi
    ;;
  catalog-service)
    start_container
    wait_for_http python -c '
import json
from urllib.request import urlopen

with urlopen("http://127.0.0.1:8000/", timeout=3) as response:
    assert json.load(response)["service"] == "catalog-service"
'
    ;;
  users-service)
    # The isolated image has no database, so the API health endpoint should return 503.
    start_container \
      --env "Jwt__SecretKey=$(openssl rand -hex 32)" \
      --env 'ConnectionStrings__DefaultConnection=Host=127.0.0.1;Database=ci;Username=ci;Timeout=1' \
      --env Hangfire__Enabled=false --env RabbitMq__Enabled=false --env Cache__Enabled=false
    wait_for_http bash -ec '
      exec 3<>/dev/tcp/127.0.0.1/8080
      printf "GET /health HTTP/1.0\r\nHost: localhost\r\n\r\n" >&3
      read -r protocol status reason <&3
      test "$status" = 503
    '
    ;;
  ai-recommender-service)
    docker run --rm -i "${isolated[@]}" --env TORCH_NUM_THREADS=1 --entrypoint python "$image" - <<'PY'
from app.infrastructure.jina_embedder import JinaV3EmbeddingFunction

embed = JinaV3EmbeddingFunction(task="retrieval.query")
vectors = embed(["A laptop for video editing"])
assert len(vectors) == 1 and len(vectors[0]) == 512
PY
    ;;
  *)
    printf 'Unknown service for image smoke test: %s\n' "$service" >&2
    exit 1
    ;;
esac
