# Dependency & Supply-Chain Security Report

**Audit Date**: 2026-12-03  
**Scope**: `.NET 10` (`users-service`) NuGet packages, Python 3.12 (`catalog-service`, `scraper-service`, `ai-recommender-service`) `requirements.txt` manifests, ML model weights, container base images, and `.github/workflows/` CI/CD supply-chain posture.

---

## 1. Verified Package Vulnerabilities (`users-service` — NuGet)

Executed `dotnet list services/users-service/UsersService.slnx package --vulnerable --include-transitive` (non-destructive local NuGet audit):

| Package | Resolved Version | Project Scope | Dependency Type | Severity | Advisory ID | Remediation |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `Newtonsoft.Json` | `11.0.1` | `Users.Infrastructure` | Transitive | **High** | `GHSA-5crp-9r3c-p9vr` | Pin/upgrade to `>= 13.0.1` (or `13.0.3+`) or eliminate transitive dependency pulling `11.0.1`. |
| `System.Security.Cryptography.Pkcs` | `8.0.1` | `Users.Infrastructure` | Transitive | **High** / **Moderate** | `GHSA-846f-f764-76mx`, `GHSA-2fmv-rv2c-59x7` | Upgrade to latest patched `9.0.x` / `10.0.x` release. |
| `System.Security.Cryptography.Pkcs` | `9.0.0` | `Users.Api` | Transitive | **High** / **Moderate** | `GHSA-846f-f764-76mx`, `GHSA-2fmv-rv2c-59x7` | Upgrade to latest patched `9.0.x` / `10.0.x` release. |
| `MailKit` | `4.10.0` | `Users.Infrastructure` | Top-Level | **Moderate** | `GHSA-9j88-vvj5-vhgr` | Upgrade `MailKit` to latest patched version. |
| `MimeKit` | `4.10.0` | `Users.Infrastructure` | Transitive | **Moderate** | `GHSA-g7hc-96xr-gvvx` | Resolved automatically when upgrading `MailKit`. |

*(Tracked as `SEC-008` in `AUDIT_FINDINGS.md`.)*

---

## 2. Python Dependency Hygiene & Lockfile Gaps

| Service | Manifest File | Lockfile / Hash Pinning | Key Risky / Heavy External Packages | Automated CI SCA (`pip-audit`) |
| :--- | :--- | :--- | :--- | :--- |
| `catalog-service` | `requirements.txt` (unpinned `>=`) | None | `fastapi>=0.115.0`, `sqlalchemy>=2.0.30`, `asyncpg>=0.30.0`, `aio-pika>=9.4.0`, `boto3>=1.34.0`, `httpx>=0.28.0`, `pillow>=11.0.0` | **Missing** |
| `scraper-service` | `requirements.txt` (unpinned `>=`) | None | `scrapling[fetchers]>=0.4.15`, `curl_cffi>=0.16.0`, `playwright>=1.49.0`, `patchright>=1.49.0`, `yt-dlp>=2024.8.0`, `openai>=1.50.0`, `rapidocr-onnxruntime>=1.2.3` | Present (`pip-audit -r requirements.txt`) |
| `ai-recommender-service` | `requirements.txt` (unpinned `>=`) | None | `torch>=2.2.0`, `sentence-transformers>=3.0.0,<5.0.0`, `transformers>=4.41.0,<5.0.0`, `chromadb>=0.5.0`, `boto3>=1.34.0`, `aio-pika>=9.4.0` | **Missing** |

**Key Findings**:
1. **No Lockfiles (`SEC-029`)**: Unpinned `>=` ranges cause builds to pull arbitrary newer versions without integrity hashes. Also note `.venv` directories observed locally (`services/catalog-service/.venv`) contained extra/newer packages than minimal production needs; production builds install straight from unpinned `requirements.txt`.
2. **`pip-audit` Not Installed Locally**: Because `pip-audit` is not present in the offline local Python environments (and network package installation is forbidden in a read-only audit), exact CVE resolution for Python packages outside CI remains unverified until `pip-audit` runs against pinned lockfiles.

---

## 3. ML Model & CI/CD Supply-Chain Posture

| Component | Risk | Evidence | Finding ID |
| :--- | :--- | :--- | :--- |
| `ai-recommender-service` (`jinaai/jina-embeddings-v3`) | `trust_remote_code=True` without immutable commit SHA (`revision=...`) | `app/infrastructure/jina_embedder.py:61-73`, `Dockerfile:20` | `SEC-024` |
| `scraper-service` (`NuExtract-2.0-2B`, `gliner_large-v2.1`) | Downloads mutable `"main"` branch (`trust_remote_code=False` on NuExtract) | `nuextract.py:44,87`, `gliner_onnx.py:55,86` | `SEC-022` |
| `.github/workflows/scraper_service_ci.yaml` | Bandit `|| true`, Trivy image scan `exit-code: '0'`, tag-pinned Actions (`@v4`/`@v6`) | `scraper_service_ci.yaml:242`, Bandit step | `SEC-028` |
| `.github/workflows/deploy_scraper_service.yaml` | Workflow-wide `contents: write`, tag-pinned Actions, exposed IAM role ARN | `deploy_scraper_service.yaml` | `SEC-028` |
| `services/users-service/Dockerfile` | Runs as `root` (fails `dockerfile_security.rego` Rule 7 & base registry Rule 2) | `services/users-service/Dockerfile:14-22`, `dockerfile_security.rego` | `SEC-009` |
