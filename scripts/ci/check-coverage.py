"""Enforce the shared PR coverage threshold using raw counts."""

import argparse
import json
from pathlib import Path
from xml.etree import ElementTree


def cobertura_counts(paths):
    lines = {}
    for path in paths:
        report = ElementTree.parse(path).getroot()
        for package in report.iter("package"):
            for source in package.iter("class"):
                for line in source.findall("lines/line"):
                    key = (package.attrib["name"], source.attrib["filename"], line.attrib["number"])
                    lines[key] = lines.get(key, False) or int(line.attrib["hits"]) > 0
    return sum(lines.values()), len(lines)


def go_counts(path):
    statements = {}
    with path.open() as report:
        if not report.readline().startswith("mode: "):
            raise ValueError("Invalid Go coverage profile")
        for row in report:
            block, size, hits = row.rsplit(maxsplit=2)
            _, covered = statements.get(block, (0, False))
            statements[block] = (int(size), covered or int(hits) > 0)
    return sum(size for size, covered in statements.values() if covered), sum(
        size for size, _ in statements.values()
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("format", choices=("cobertura", "go", "c8"))
    parser.add_argument("report", type=Path, nargs="+")
    args = parser.parse_args()

    if args.format == "cobertura":
        covered, total = cobertura_counts(args.report)
    elif args.format == "go":
        covered, total = go_counts(args.report[0])
    else:
        lines = json.loads(args.report[0].read_text())["total"]["lines"]
        covered, total = lines["covered"], lines["total"]

    if total <= 0 or not 0 <= covered <= total:
        raise SystemExit("Coverage report has no valid measurements")
    print(f"Unit test coverage: {covered}/{total} ({100 * covered / total:.4f}%)", flush=True)
    if 4 * covered <= 3 * total:
        raise SystemExit("Unit test coverage must be above 75%.")


if __name__ == "__main__":
    main()
