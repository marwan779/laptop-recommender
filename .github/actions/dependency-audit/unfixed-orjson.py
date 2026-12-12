"""Allow only the reviewed orjson advisories that still have no recorded fix."""

import json
import os
from urllib.request import urlopen

ADVISORY_IDS = (
    "PYSEC-2026-4403",
    "PYSEC-2026-4404",
    "PYSEC-2026-4405",
    "PYSEC-2026-4406",
)


def is_unfixed(advisory, advisory_id):
    if advisory.get("id") != advisory_id or advisory.get("withdrawn"):
        return False

    affected = [
        entry
        for entry in advisory.get("affected", [])
        if entry.get("package", {}).get("ecosystem") == "PyPI"
        and entry.get("package", {}).get("name") == "orjson"
    ]
    if not affected or not all(entry.get("ranges") or entry.get("versions") for entry in affected):
        return False

    return not any(
        "fixed" in event
        for entry in affected
        for version_range in entry.get("ranges", [])
        for event in version_range["events"]
    )


def main():
    unfixed = []
    for advisory_id in ADVISORY_IDS:
        try:
            with urlopen(f"https://api.osv.dev/v1/vulns/{advisory_id}", timeout=10) as response:
                advisory = json.load(response)
            if is_unfixed(advisory, advisory_id):
                print(f"{advisory_id}: orjson exception active (no fixed version listed)")
                unfixed.append(advisory_id)
        except (OSError, ValueError) as error:
            print(f"{advisory_id}: advisory lookup failed, exception unavailable ({error})")

    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
        print(f"ids={' '.join(unfixed)}", file=output)


if __name__ == "__main__":
    main()
