"""Select services from a PR merge or a main branch push."""

import json
import os
import subprocess

SERVICES = {
    "scraper-service": "services/scraper-service/",
    "catalog-service": "services/catalog-service/",
    "ai-recommender-service": "services/ai-recommender-service/",
    "users-service": "services/users-service/",
    "frontend": "frontend/",
    "notifications-service": "services/notifications-service/",
}
PYTHON_SERVICES = {"scraper-service", "catalog-service", "ai-recommender-service"}
BACKEND_AUDIT_SERVICES = {"catalog-service", "ai-recommender-service", "users-service"}


def select_services(paths):
    selected = set()
    for path in paths:
        service = next(
            (
                name
                for name, directory in SERVICES.items()
                if path.startswith(directory)
            ),
            None,
        )
        if service is None:
            return list(SERVICES)
        selected.add(service)
    return [service for service in SERVICES if not selected or service in selected]


def changed_paths():
    base = os.environ.get("PUSH_BASE_SHA", "HEAD^1")
    if base != "HEAD^1":
        # New branches or force pushes may lack the previous commit locally.
        previous = subprocess.run(
            ["git", "cat-file", "-e", f"{base}^{{commit}}"],
            check=False,
            stderr=subprocess.DEVNULL,
        )
        if previous.returncode != 0:
            return []
    changes = subprocess.check_output(
        ["git", "diff", "--no-renames", "--name-only", "-z", base, "HEAD", "--"]
    )
    return [os.fsdecode(path) for path in changes.split(b"\0") if path]


def main():
    services = select_services(changed_paths())
    print("Selected services:", ", ".join(services))
    matrices = {
        "services": services,
        "non_scraper": [
            service for service in services if service != "scraper-service"
        ],
        "python": [service for service in services if service in PYTHON_SERVICES],
        "backend_audit": [
            service for service in services if service in BACKEND_AUDIT_SERVICES
        ],
    }
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
        for name, matrix in matrices.items():
            print(f"{name}={json.dumps(matrix)}", file=output)


if __name__ == "__main__":
    main()
