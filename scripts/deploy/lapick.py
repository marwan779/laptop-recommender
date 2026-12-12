#!/usr/bin/env python3
"""Deploy approved Lapick release images and report results to GitHub."""

import argparse
from contextlib import contextmanager
import fcntl
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time

SERVICES = (
    "frontend", "catalog-service", "scraper-service", "users-service",
    "notifications-service", "ai-recommender-service",
)
BATCH_SERVICE = "ai-recommender-service"
BATCH_READY = "Image ready for next batch"
GATEWAY_PROBES = {
    "frontend": ("/", "200"),
    "catalog-service": ("/health", "200"),
    "users-service": ("/api/v1/users/auth/me", "401"),
}
DIGEST = re.compile(r"sha256:[0-9a-f]{64}")
TAG = re.compile(r"([a-z-]+)-v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)")
RELEASE_KEYS = ("service", "tag", "image", "digest", "commit", "rollout_deadline")


def run(*command, timeout=30):
    env = None
    if command[0] == "gh" and os.environ.get("CREDENTIALS_DIRECTORY"):
        token = Path(os.environ["CREDENTIALS_DIRECTORY"]) / "github-token"
        env = {**os.environ, "GH_TOKEN": token.read_text().strip(), "GH_PROMPT_DISABLED": "1"}
    result = subprocess.run(command, text=True, capture_output=True, timeout=timeout, env=env)
    if result.returncode:
        raise RuntimeError(f"{' '.join(command[:3])} exited {result.returncode}")
    return result.stdout.strip()


def github(repo, endpoint, *flags):
    return run("gh", "api", f"repos/{repo}/{endpoint}", *flags)


def version(tag):
    match = TAG.fullmatch(tag)
    if match and match[1] in SERVICES:
        return match[1], tuple(int(part) for part in match.groups()[1:])
    return None


def latest_releases(releases):
    latest = {}
    for release in releases:
        parsed = version(release["tag_name"])
        if release["draft"] or release["prerelease"] or not release["published_at"] or not parsed:
            continue
        service, number = parsed
        if service not in latest or number > latest[service][0]:
            latest[service] = number, release
    return {service: release for service, (_, release) in latest.items()}


def image_name(args, service):
    return f"ghcr.io/{args.repo.split('/')[0].lower()}/{args.image_prefix}-{service}"


def validate_release(manifest, service, tag, image):
    if (
        manifest.get("service") != service or manifest.get("tag") != tag
        or manifest.get("image") != image
        or not DIGEST.fullmatch(manifest.get("digest", ""))
        or not re.fullmatch(r"[0-9a-f]{40}", manifest.get("commit", ""))
        or type(manifest.get("deployment_id")) is not int or manifest["deployment_id"] <= 0
        or type(manifest.get("rollout_deadline")) is not int
    ):
        raise ValueError(f"{tag}: invalid or missing VM deployment metadata")


def last_status(repo, deployment_id):
    statuses = json.loads(github(repo, f"deployments/{deployment_id}/statuses?per_page=1"))
    return statuses[0] if statuses else {}


def validate_deployment(repo, manifest):
    deployment = json.loads(github(repo, f"deployments/{manifest['deployment_id']}"))
    payload = deployment["payload"]
    if isinstance(payload, str):
        payload = json.loads(payload)
    if (
        deployment["task"] != "lapick:vm"
        or deployment["environment"] != f"production/{manifest['service']}"
        or deployment["sha"] != manifest["commit"]
        or any(payload.get(key) != manifest[key] for key in RELEASE_KEYS)
    ):
        raise ValueError(f"{manifest['tag']}: GitHub deployment does not match the release")


def wait_for_vm(args):
    deadline = time.monotonic() + args.seconds
    while time.monotonic() < deadline:
        try:
            status = last_status(args.repo, args.deployment_id)
        except (RuntimeError, subprocess.TimeoutExpired):
            status = {}
        state = status.get("state")
        if state == "success" or (
            args.service == BATCH_SERVICE and state == "pending" and status.get("description") == BATCH_READY
        ):
            print(f"Deployment {args.deployment_id}: {status.get('description') or state}")
            return 0
        if state in {"error", "failure", "inactive"}:
            print(f"Deployment {args.deployment_id}: {status.get('description') or state}")
            return 1
        time.sleep(15)
    print(f"Deployment {args.deployment_id}: rollout unconfirmed before timeout", file=sys.stderr)
    return 1


def atomic_json(path, data):
    temporary = path.with_suffix(".tmp")
    with temporary.open("w", encoding="utf-8") as file:
        json.dump(data, file, indent=2)
        file.write("\n")
        file.flush()
        os.fsync(file.fileno())
    temporary.replace(path)


@contextmanager
def locked_state(directory):
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (directory / "deploy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        path = directory / "state.json"
        state = json.loads(path.read_text()) if path.exists() else {
            "active": {}, "failed": {}, "outbox": [], "inflight": None,
        }
        yield state


def save(args, state):
    atomic_json(args.state_dir / "state.json", state)


def queue_status(state, record, status, description):
    if record.get("deployment_id"):
        state["outbox"].append({
            "id": record["deployment_id"], "state": status, "description": description[:140],
        })


def flush_statuses(args, state):
    while state["outbox"]:
        notice = state["outbox"][0]
        github(
            args.repo, f"deployments/{notice['id']}/statuses",
            "-f", f"state={notice['state']}", "-f", f"description={notice['description']}",
            "-F", "auto_inactive=false",
        )
        state["outbox"].pop(0)
        save(args, state)


def reference(record):
    return f"{record['image']}@{record['digest']}"


def compose(args, *options, override=None, timeout=30):
    file = args.compose.resolve()
    command = ["docker", "compose", "--project-directory", str(file.parent), "-f", str(file)]
    if override:
        command.extend(("-f", str(override)))
    return run(*command, *options, timeout=timeout)


def write_override(args, records):
    path = args.state_dir / "images.json"
    atomic_json(path, {"services": {service: {"image": reference(record)} for service, record in records.items()}})
    return path


def verify_running_image(args, service, record, override=None):
    container = compose(args, "ps", "--status", "running", "-q", service, override=override)
    if not container:
        raise RuntimeError(f"{service} has no running container")
    actual = run("docker", "inspect", "--format", "{{.Image}}", container)
    expected = run("docker", "image", "inspect", "--format", "{{.Id}}", reference(record))
    if actual != expected:
        raise RuntimeError(f"{service} is running a different digest")


def gateway_probe(args, service, override):
    compose(args, "exec", "-T", "nginx", "nginx", "-t", override=override)
    compose(args, "exec", "-T", "nginx", "nginx", "-s", "reload", override=override)
    path, expected = GATEWAY_PROBES[service]
    ca = ("--cacert", str(args.gateway_ca)) if args.gateway_ca else ()
    for _ in range(5):
        try:
            status = run(
                "curl", "--silent", "--show-error", "--noproxy", "*", "--max-time", "5",
                "--user-agent", "LapickDeploymentCheck/1", "--resolve", f"{args.gateway}:443:127.0.0.1",
                *ca, "--output", "/dev/null", "--write-out", "%{http_code}", f"https://{args.gateway}{path}",
                timeout=7,
            )
        except (RuntimeError, subprocess.TimeoutExpired):
            status = "unreachable"
        if status == expected:
            return
        time.sleep(2)
    raise RuntimeError(f"{service} gateway probe returned HTTP {status}, expected {expected}")


def apply_image(args, records, service):
    override = write_override(args, records)
    compose(args, "config", "--quiet", override=override)
    compose(
        args, "up", "--detach", "--no-deps", "--no-build", "--pull", "never", "--wait",
        "--wait-timeout", "120", service, override=override, timeout=150,
    )
    verify_running_image(args, service, records[service], override)
    if service in GATEWAY_PROBES:
        gateway_probe(args, service, override)


def rollback(args, state, manifest):
    service = manifest["service"]
    previous = state["active"][service]
    try:
        apply_image(args, state["active"], service)
    except (RuntimeError, subprocess.TimeoutExpired):
        queue_status(state, manifest, "error", f"{manifest['tag']} failed; rollback unconfirmed")
        save(args, state)
        raise
    state["failed"][service] = manifest["tag"]
    state["inflight"] = None
    queue_status(state, manifest, "failure", f"{manifest['tag']} failed; restored {previous['tag']}")
    save(args, state)


def rollout(args, state, manifest):
    service, tag = manifest["service"], manifest["tag"]
    previous = state["active"].get(service)
    print(f"{service}: {previous['tag'] if previous else '(none)'} -> {tag} ({manifest['digest']})")
    if not args.apply:
        return

    if service != BATCH_SERVICE and previous is None:
        queue_status(state, manifest, "error", f"{service}: no adopted digest for rollback")
        save(args, state)
        flush_statuses(args, state)
        return
    if service in GATEWAY_PROBES and args.gateway_ca and not args.gateway_ca.is_file():
        queue_status(state, manifest, "error", "Gateway CA certificate is unavailable")
        save(args, state)
        flush_statuses(args, state)
        return
    queue_status(state, manifest, "in_progress", f"Preparing {tag}")
    save(args, state)
    flush_statuses(args, state)
    try:
        run("docker", "pull", reference(manifest), timeout=300)
    except (RuntimeError, subprocess.TimeoutExpired):
        state["failed"][service] = tag
        print(f"{tag}: image pull failed", file=sys.stderr)
        queue_status(state, manifest, "failure", f"{tag} could not be pulled; running image unchanged")
        save(args, state)
        flush_statuses(args, state)
        return
    if time.time() >= manifest["rollout_deadline"]:
        queue_status(state, manifest, "error", "Deployment window expired before rollout")
        save(args, state)
        flush_statuses(args, state)
        return

    records = {**state["active"], service: manifest}
    if service == BATCH_SERVICE:
        write_override(args, records)
        queue_status(state, manifest, "pending", BATCH_READY)
    else:
        state["inflight"] = manifest
        save(args, state)
        try:
            apply_image(args, records, service)
        except (RuntimeError, subprocess.TimeoutExpired) as error:
            print(f"{tag}: {error}", file=sys.stderr)
            rollback(args, state, manifest)
            flush_statuses(args, state)
            return
        queue_status(state, manifest, "success", f"Running {tag} and verified healthy")
        queue_status(state, previous, "inactive", f"Replaced by {tag}")
        state["inflight"] = None
    state["active"] = records
    state["failed"].pop(service, None)
    save(args, state)
    flush_statuses(args, state)


def reconcile(args, state):
    if args.apply:
        flush_statuses(args, state)
        if state["inflight"]:
            rollback(args, state, state["inflight"])
            flush_statuses(args, state)
    raw = github(args.repo, "releases?per_page=100", "--paginate", "--jq", ".[]")
    latest = latest_releases(json.loads(line) for line in raw.splitlines())
    for service in args.service:
        release = latest.get(service)
        if not release:
            continue
        tag = release["tag_name"]
        active = state["active"].get(service)
        if (active and version(tag)[1] <= version(active["tag"])[1]) or state["failed"].get(service) == tag:
            continue
        if not any(asset["name"] == "lapick-image.json" for asset in release["assets"]):
            print(f"{tag}: no image manifest")
            continue
        manifest = json.loads(run(
            "gh", "release", "download", tag, "--repo", args.repo,
            "--pattern", "lapick-image.json", "--output", "-",
        ))
        if "deployment_id" not in manifest:
            print(f"{tag}: release was published without a VM rollout request")
            continue
        validate_release(manifest, service, tag, image_name(args, service))
        validate_deployment(args.repo, manifest)
        if time.time() >= manifest["rollout_deadline"]:
            print(f"{tag}: deployment window expired")
            continue
        status = last_status(args.repo, manifest["deployment_id"]).get("state")
        if status in {"error", "failure", "success", "inactive"}:
            continue
        rollout(args, state, manifest)


def adopt(args, state):
    if version(args.tag) is None or version(args.tag)[0] != args.service or not DIGEST.fullmatch(args.digest):
        raise ValueError("adopt requires a matching service tag and sha256 digest")
    record = {"tag": args.tag, "image": image_name(args, args.service), "digest": args.digest}
    verify_running_image(args, args.service, record)
    state["active"][args.service] = record
    write_override(args, state["active"])
    save(args, state)


def run_batch(args, state):
    manifest = state["active"].get(BATCH_SERVICE)
    if not manifest:
        raise RuntimeError("No approved AI batch image has been prepared")
    flush_statuses(args, state)
    previous = state.get("last_batch")
    first_run = previous is None or previous["deployment_id"] != manifest["deployment_id"]
    if first_run:
        queue_status(state, manifest, "in_progress", f"Running batch with {manifest['tag']}")
        save(args, state)
        flush_statuses(args, state)
    override = write_override(args, state["active"])
    try:
        compose(
            args, "run", "--rm", "--no-deps", "--pull", "never", "-T", BATCH_SERVICE,
            override=override, timeout=args.seconds,
        )
    except (RuntimeError, subprocess.TimeoutExpired):
        if first_run:
            queue_status(state, manifest, "failure", f"Batch failed with {manifest['tag']}")
            save(args, state)
            flush_statuses(args, state)
        raise
    if first_run:
        queue_status(state, manifest, "success", f"Batch succeeded with {manifest['tag']}")
        if previous:
            queue_status(state, previous, "inactive", f"Replaced by {manifest['tag']}")
        state["last_batch"] = manifest
        save(args, state)
        flush_statuses(args, state)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", required=True, help="GitHub owner/repository")
    parser.add_argument("--compose", type=Path, default=Path("docker-compose.yml"))
    parser.add_argument("--state-dir", type=Path, default=Path("/var/lib/lapick-delivery"))
    parser.add_argument("--image-prefix", default="lapick")
    parser.add_argument("--gateway", default="lappick.site")
    parser.add_argument("--gateway-ca", type=Path, help="CA certificate bundle for the local TLS gateway")
    commands = parser.add_subparsers(dest="command", required=True)
    wait = commands.add_parser("wait")
    wait.add_argument("--deployment-id", type=int, required=True)
    wait.add_argument("--service", choices=SERVICES, required=True)
    wait.add_argument("--seconds", type=int, default=1200)
    watch = commands.add_parser("reconcile")
    watch.add_argument("--service", choices=SERVICES, action="append", required=True)
    watch.add_argument("--apply", action="store_true")
    seed = commands.add_parser("adopt")
    seed.add_argument("--service", choices=SERVICES[:-1], required=True)
    seed.add_argument("--tag", required=True)
    seed.add_argument("--digest", required=True)
    batch = commands.add_parser("batch")
    batch.add_argument("--seconds", type=int, default=1800)
    args = parser.parse_args()
    try:
        if args.command == "wait":
            return wait_for_vm(args)
        with locked_state(args.state_dir) as state:
            {"reconcile": reconcile, "adopt": adopt, "batch": run_batch}[args.command](args, state)
    except BlockingIOError:
        print("Another VM delivery command is running")
        return 1
    except (OSError, RuntimeError, ValueError, subprocess.TimeoutExpired) as error:
        print(f"Delivery error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
