"""Select PR services from the merge commit and its base parent."""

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
    changes = subprocess.check_output(
        ["git", "diff", "--no-renames", "--name-only", "-z", "HEAD^1", "HEAD", "--"]
    )
    return [os.fsdecode(path) for path in changes.split(b"\0") if path]


def main():
    services = select_services(changed_paths())
    print("Selected services:", ", ".join(services))
    matrices = {
        "services": services,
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
