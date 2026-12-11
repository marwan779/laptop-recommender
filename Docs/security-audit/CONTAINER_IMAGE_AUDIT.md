# Container image audit

**7 December 2026 · Linux amd64**

Trivy 0.77.0 scanned six cached application images and four cached Compose dependency images using the vulnerability database updated at 07:04 UTC on 7 December. Counts are package findings, so one CVE can be counted for multiple affected packages. The cached images are the comparison baseline. Semgrep and Bandit checked the current source separately.

## Application images

| Service | Baseline critical | Baseline high | Base selected and verification |
| --- | ---: | ---: | --- |
| Frontend | 3 | 77 | Nginx 1.30 Alpine runtime and Node 22 Alpine 3.24 builder. The runtime assembled with cached frontend assets passed its smoke test and scanned at **0 critical and 13 high**. Fresh Node build pending after registry timeouts. |
| Catalog | 0 | 54 | Python 3.12 slim on Debian Trixie, pinned explicitly. The rebuild reached Python dependency installation, where PyPI resolution failed. |
| Scraper | 1 | 93 | Python 3.12 slim on Debian Trixie, retaining glibc for Playwright. Fresh application rebuild and scan pending. |
| AI recommender | 3 | 64 | Python 3.12 slim on Debian Trixie, retaining glibc for the native Python wheels. Fresh application rebuild and scan pending. |
| Users | 0 | 0 | .NET 10 SDK and ASP.NET runtime on Ubuntu Noble. The existing runtime family had zero critical or high findings. The new pinned image rebuild was blocked by registry timeouts. |
| Notifications | 3 | 33 | Go 1.26.11 builder and Alpine 3.24 runtime. The rebuilt image had **3 critical and 14 high** findings, down from 59 to 39 findings across all severities. Go unit tests and the service smoke test passed. |

Dockerfiles pin all external build and runtime bases by manifest digest. The explicit Python Trixie tag resolves to the same digest as the floating Python 3.12 slim tag at audit time. The pinned base scan found 0 critical and 54 high findings. A comparable Bookworm scan was blocked by a registry timeout, so a Python base-image improvement has yet to be verified. The image choice and digest pin provide repeatable builds. Future fixes require a pin update and a scan of the newly built application image.

## Critical findings and dependency follow-up

| Image | Affected package and findings | Fix in this scan |
| --- | --- | --- |
| Frontend and gateway baseline | Alpine Brotli `CVE-2026-111497` and OpenSSL `CVE-2026-31789` in both `libcrypto3` and `libssl3` | All three baseline package findings cleared in the pinned gateway image and the frontend runtime assembled with cached assets. |
| Scraper baseline | Debian `libxml2` `CVE-2026-6653` | Trivy lists no fixed Debian version. Keep the finding in the gate and track the distro advisory. |
| AI recommender baseline | `chromadb 1.5.9` `CVE-2026-45829` and `CVE-2026-45833` | Trivy lists no fixed version. Review the affected feature and deployment exposure before considering any exception. |
| AI recommender baseline | `sentence-transformers 4.1.0` `CVE-2026-68770` | Trivy lists `5.6.0`. Test model loading and recommendation output before upgrading. |
| Notifications rebuilt | `amqp091-go v1.10.0` `CVE-2026-77405`, `CVE-2026-77408`, and `CVE-2026-77411` | Trivy lists `v1.13.0` for these three. Use at least `v1.14.0` to cover the additional reachable advisory reported by `govulncheck`. |
| PostgreSQL baseline | Go standard library inside a bundled binary, `CVE-2025-68121` | Patched Go versions exist. Look for a rebuilt PostgreSQL 18 image containing a patched binary. |
| RabbitMQ baseline | Alpine OpenSSL `CVE-2026-31789` in both `libcrypto3` and `libssl3` | Trivy lists `3.5.6-r0` for both packages. Validate an updated broker image with the existing data and clients before changing tracks. |

On notifications, `govulncheck` found ten reachable RabbitMQ client advisories after the rebuild. It reported zero reachable standard-library findings with Go 1.26.11. The AI image also showed high findings in `torch`, `transformers`, `chromadb`, and Python packaging dependencies. Trivy detected package versions for the AI image. Reachability was not assessed for those Python advisories.

No CVE exceptions were added. The existing critical gate will reject images that retain critical findings. A finding without a listed fix remains open.

## Compose dependencies

| Dependency image | Baseline critical | Baseline high | Change |
| --- | ---: | ---: | --- |
| Nginx gateway | 3 | 77 | The pinned Nginx 1.30 Alpine image scanned at **0 critical and 13 high**. |
| PostgreSQL 18 Alpine | 1 | 39 | Pinned the existing major and Alpine variant. |
| RabbitMQ 3.13 management Alpine | 2 | 81 | Pinned the existing broker image. |
| Redis 7 Alpine | 0 | 7 | Pinned the existing Redis image. |

Both Compose files rendered successfully with the pinned dependency images. The VM Compose file continues to read application versions from the existing release tag variables.

## Static checks

- Semgrep scanned 62 frontend, 158 users, and 24 notifications source files with zero findings and zero scan errors.
- Bandit reported zero medium or high findings for the scraper, catalog, and AI recommender application directories.
- Trivy configuration checks passed on all six Dockerfiles with 27 rules per file.
- GitHub Actions workflow validation and the Git whitespace check passed.

Complete the remaining builds in CI and scan their final digests. Runtime Trivy scans cover files in the final image. JavaScript bundled into frontend assets still needs the lockfile dependency audit in CI.

## PR #75 follow-up

The hosted scan reproduced the critical findings for the notifications, scraper, and AI images.

- Notifications now uses `amqp091-go v1.17.0`, which includes the fixes identified by the hosted dependency audit.
- The scraper now builds and runs on pinned Ubuntu 24.04 with Python 3.12. Ubuntu ships a fix for the `libxml2` finding `CVE-2026-6653`. [Ubuntu security advisory](https://ubuntu.com/security/CVE-2026-6653)
- AI now pins Sentence Transformers to the fixed version `5.6.0`. Trivy still flags `CVE-2026-45829` and `CVE-2026-45833` in the latest published ChromaDB wheel, `1.5.9`. The service uses ChromaDB in-process through `PersistentClient`. The upstream advisories describe the Python HTTP server, and both findings are tracked as approved exceptions while Trivy lists no fixed version. [Upstream release issue](https://github.com/chroma-core/chroma/issues/7909)
- Python dependency audits for AI and the scraper also report four unfixed advisories in `orjson 3.13.0`. ChromaDB and Scrapling require it, respectively. [PyPI release](https://pypi.org/project/orjson/) · [OSV advisory](https://osv.dev/vulnerability/PYSEC-2026-4403)

The dependency gate records the four `orjson` exceptions for AI and the scraper only when OSV lists no fixed version. If OSV cannot be reached, the exception does not apply. The image gate allows the two listed ChromaDB findings for AI only while Trivy reports no fixed version. Other dependencies, secret findings, and image findings still use the existing gates.
