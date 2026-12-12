# VM delivery for Lapick

**Start with the server you have.** It uses `docker-compose-local.yml` and builds images on the VM. Keep that file as the base for the first rollout. Move only Frontend to a published image. The watcher adds a small Compose override that tells Docker which Frontend image to use. Every other service can keep using its local build. [How Compose overrides work](https://docs.docker.com/compose/how-tos/multiple-compose-files/merge/)

```text
Approve a stable Frontend release in GitHub
  → VM pulls the exact image approved in that release
  → VM updates and checks Frontend
  → VM reports success or failure to GitHub
```

## Start on your current main checkout

On the VM, open the Lapick directory you already use with `docker-compose-local.yml`.

```sh
pwd
git branch --show-current
git log -1 --oneline
command -v python3 openssl gh curl
test -f docker-compose-local.yml
test -f scripts/deploy/lapick.py
test -f ops/lapick-delivery/lapick-delivery.service
```

If either delivery file is missing, bring the delivery PR onto `main` before setting up its timer. Keep using the same Compose directory and project name. The server can continue building locally while you set up access.

| Name | What it means |
| --- | --- |
| `lapick-deploy` | A **Linux account on the VM**. The timer uses it to run Docker. It is separate from your SSH login and GitHub account. |
| `Lapick VM Delivery` | A **GitHub App** the repo owner installs so the VM can read releases and report deployment results. |
| App private key | The **`.pem` file GitHub downloads** when the owner generates a private key for that app. It is separate from your SSH key. |
| Installation token | A **one-hour GitHub credential** made using the App key. The watcher reads this token to call GitHub. |
| GHCR token | A **Docker pull credential**. You need it only if the Frontend image is private. |

## 1. Create the Linux account on the VM

The account gives the watcher its own Docker login and a place to save the rollback version. Include these commands in the approved VM setup.

```sh
if ! id lapick-deploy >/dev/null 2>&1; then
  sudo useradd --system --user-group --create-home \
    --home-dir /var/lib/lapick-deploy --shell /usr/sbin/nologin lapick-deploy
fi
sudo usermod -aG docker lapick-deploy
sudo install -d -m 0700 -o lapick-deploy -g lapick-deploy /var/lib/lapick-delivery
sudo -H -u lapick-deploy docker info --format '{{.ServerVersion}}'
sudo -H -u lapick-deploy test -r "$PWD/docker-compose-local.yml"
sudo -H -u lapick-deploy test -r "$PWD/scripts/deploy/lapick.py"
```

Docker should print its version. The last two checks should exit successfully. If they fail, give `lapick-deploy` traversal access to the checkout directory and read access to the Compose and watcher files. It also needs to read whatever environment files the existing Compose project uses. Keep those permissions specific to this account. Membership in the `docker` group gives host-level control. [Docker access](https://docs.docker.com/engine/install/linux-postinstall/#manage-docker-as-a-non-root-user)

## 2. Ask the owner to create and install the GitHub App

**An owner of the `lappick` organization does this in GitHub.** The repository is now `lappick/laPick`. If the App was installed before the move, confirm that its installation in the `lappick` organization includes `laPick`. Use that installation's ID for the VM.

1. Open the **lappick organization settings → Developer settings → GitHub Apps → New GitHub App**. Name it **Lapick VM Delivery** and enter `https://github.com/lappick/laPick` as its homepage.
2. Turn off **Webhook → Active** and leave the callback URL blank. The VM calls GitHub directly.
3. Under **Repository permissions**, set **Contents → Read-only** and **Deployments → Read and write**. Choose **Only on this account**, then create the app.
4. Open **Install App → Only select repositories**, select `laPick`, and install. Record the **App ID** from the app settings and the **Installation ID** from the installation settings URL.
5. In the app settings, click **Generate a private key** to download the `.pem`. You need that file and both IDs for the VM setup. [Register an app](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app) · [Install an app](https://docs.github.com/en/apps/using-github-apps/installing-your-own-github-app)

## 3. Copy the downloaded key to the VM

If the owner has SSH access to the VM, they can copy the file directly. Otherwise, have them share the file with you through an encrypted file transfer, then copy it from your computer. Keep it out of the Git checkout, chat, and email.

On the computer with the downloaded file, substitute the filename and your normal VM SSH address.

```sh
chmod 600 ./downloaded-github-app-key.pem
scp ./downloaded-github-app-key.pem VM_SSH_USER@VM_HOST:~/lapick-app-key.pem
```

On the VM, install the key where only root can read it. Remove the temporary copy after the install succeeds.

```sh
sudo install -d -m 0755 /etc/lapick-delivery
sudo install -d -m 0700 /etc/lapick-delivery/private
sudo install -m 0600 -o root -g root "$HOME/lapick-app-key.pem" /etc/lapick-delivery/private/github-app.pem &&
  rm -- "$HOME/lapick-app-key.pem"
```

## 4. Set up token renewal on the VM

GitHub expires the installation token after one hour. The watcher reads `/run/lapick-credentials/github-token`, so the VM needs a separate helper to create and renew that file. This example runs the helper every 30 minutes. It uses `python3` and `openssl` already on the VM. [GitHub installation tokens](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)

<details>
<summary>Copy the token helper and timer commands</summary>

Replace the two example IDs with the values from step 2.

```sh
sudo tee /etc/lapick-delivery/private/github-app.env >/dev/null <<'EOF_IDS'
LAPICK_APP_ID=123456
LAPICK_INSTALLATION_ID=789012
EOF_IDS
sudo chmod 0600 /etc/lapick-delivery/private/github-app.env
```

Install the helper. It stores the token without printing it.

```sh
sudo install -d -m 0755 /usr/local/libexec
sudo tee /usr/local/libexec/lapick-refresh-token.py >/dev/null <<'EOF_TOKEN'
import base64
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
from urllib.request import Request, urlopen

def encode(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=")

now = int(time.time())
app_id = int(os.environ["LAPICK_APP_ID"])
installation = int(os.environ["LAPICK_INSTALLATION_ID"])
header = encode(b'{"alg":"RS256","typ":"JWT"}')
claims = encode(json.dumps({"iat": now - 60, "exp": now + 540, "iss": app_id}).encode())
unsigned = b".".join((header, claims))
signature = subprocess.run(
    ["openssl", "dgst", "-sha256", "-sign", "/etc/lapick-delivery/private/github-app.pem"],
    input=unsigned, capture_output=True, check=True,
).stdout
jwt = b".".join((unsigned, encode(signature))).decode()
request = Request(
    f"https://api.github.com/app/installations/{installation}/access_tokens",
    data=json.dumps({
        "repositories": ["laPick"],
        "permissions": {"contents": "read", "deployments": "write"},
    }).encode(),
    headers={
        "Authorization": f"Bearer {jwt}",
        "Accept": "application/vnd.github+json",
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2026-03-10",
    },
    method="POST",
)
with urlopen(request, timeout=20) as response:
    token = json.load(response)["token"]
directory = Path("/run/lapick-credentials")
with tempfile.NamedTemporaryFile(dir=directory, mode="w", encoding="utf-8", delete=False) as file:
    file.write(token + "\n")
    temporary = Path(file.name)
temporary.replace(directory / "github-token")
EOF_TOKEN
```

Install and start the **token timer**. This does not start the deployment timer.

```sh
sudo tee /etc/systemd/system/lapick-github-token.service >/dev/null <<'EOF_SERVICE'
[Unit]
Description=Refresh the Lapick GitHub App token
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
EnvironmentFile=/etc/lapick-delivery/private/github-app.env
RuntimeDirectory=lapick-credentials
RuntimeDirectoryMode=0700
RuntimeDirectoryPreserve=yes
ExecStart=/usr/bin/python3 /usr/local/libexec/lapick-refresh-token.py
EOF_SERVICE

sudo tee /etc/systemd/system/lapick-github-token.timer >/dev/null <<'EOF_TIMER'
[Unit]
Description=Renew the Lapick GitHub App token

[Timer]
OnBootSec=30s
OnUnitActiveSec=30min

[Install]
WantedBy=timers.target
EOF_TIMER

sudo systemctl daemon-reload
sudo systemctl start lapick-github-token.service &&
  sudo systemctl enable --now lapick-github-token.timer
sudo test -s /run/lapick-credentials/github-token
sudo systemctl list-timers lapick-github-token.timer
```

The file check should pass and the timer list should show a next run. If token creation fails, check `sudo journalctl -u lapick-github-token.service -n 30`. For a GitHub `401`, check the App ID, key, and VM clock. For a `404`, check the Installation ID and that the installation includes the repo.

</details>

## 5. Check whether Docker needs a GHCR login

If the Frontend package is **public**, skip Docker login. If it is **private**, ask the package owner to give your pull account read access. On that GitHub account, open **Settings → Developer settings → Personal access tokens → Tokens (classic)** and make a token with `read:packages` only.

On the VM, log in as the same Linux user the timer runs as. Paste the token at Docker's password prompt.

```sh
sudo -H -u lapick-deploy docker login ghcr.io --username YOUR_GITHUB_USERNAME
```

This login lets Docker download the image. The GitHub App token handles release lookups and rollout results. [GHCR authentication](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry#authenticating-to-the-container-registry)

## 6. Move Frontend over once

Do the first switch during an approved VM change, with automatic delivery disabled for Frontend. Use the same checkout directory, Compose project name, and environment files you use today. That keeps the existing containers, networks, and volumes associated with the same project.

1. **Save the local Frontend image.** Give the image currently running a local backup tag. You can use it to recover if the first switch fails.
2. **Choose and pull one stable Frontend release.** Read its `lapick-image.json` asset in GitHub. Use its `image` and `digest` together, such as `ghcr.io/lappick/lapick-frontend@sha256:…`. Pull it before replacing the container so a registry failure leaves the current site serving.
3. **Switch just Frontend.** Apply a temporary override with that image and target only `frontend`. `--no-build` uses the pulled image, and `--no-deps` leaves related services alone. Reload Nginx after the replacement so it picks up Frontend's container address, then check the site through HTTPS. Expect a brief interruption when the single Frontend container is replaced. [Compose rollout options](https://docs.docker.com/reference/cli/docker/compose/up/)

Choose a release built under the new `lappick` namespace. If you only have
a prerelease from the old namespace, publish a new candidate from the moved
repository before promoting it. The approved change can use the commands
below. Replace the image reference with the value from the release asset.

```sh
compose_file=docker-compose-local.yml
release_image='ghcr.io/lappick/lapick-frontend@sha256:<release-digest>'
frontend_id=$(docker compose -f "$compose_file" ps -q frontend)
running_image=$(docker inspect --format '{{.Image}}' "$frontend_id")
docker image tag "$running_image" lapick-frontend:before-delivery

docker pull "$release_image"
override=$(mktemp --suffix=.yml)
printf 'services:\n  frontend:\n    image: "%s"\n' "$release_image" > "$override"
docker compose -f "$compose_file" -f "$override" up -d --no-deps --no-build --pull never --wait frontend
docker compose -f "$compose_file" exec -T nginx nginx -t &&
  docker compose -f "$compose_file" exec -T nginx nginx -s reload
```

If the first switch fails, set the override's image to `lapick-frontend:before-delivery`, repeat the targeted Compose command and Nginx reload, and verify HTTPS. Keep the backup image until you've verified the first automatic rollout.

## 7. Hand Frontend to the watcher

| Step | Why it matters |
| --- | --- |
| **Adopt the running release.** Run `adopt` below with its stable tag and digest. | The watcher verifies which image is really running and saves it as the rollback point. A local build normally has a different image ID, which is why this comes after the first switch. |
| **Try a dry run and then enable the timer through the approved change.** Point the sample [systemd service](../ops/lapick-delivery/lapick-delivery.service) at your live checkout and add `--compose docker-compose-local.yml` before `reconcile`. Keep `--service frontend`. | The dry run reads release metadata without changing containers. The timer updates only the service you give it, using the same Compose project as today. |
| **Set `LAPICK_VM_DELIVERY_SERVICES` to `frontend` in GitHub and promote the next Frontend release.** | Promotion now creates a GitHub Deployment and waits for the VM to confirm the rollout. |

Run these from the live Compose directory. The second command runs a
one-time dry run with the same GitHub credential as the timer. It reads
GitHub metadata without deploying or posting a status.

```sh
sudo -H -u lapick-deploy python3 scripts/deploy/lapick.py \
  --repo lappick/laPick --compose docker-compose-local.yml \
  adopt --service frontend --tag '<stable-frontend-tag>' --digest 'sha256:<release-digest>'

sudo systemd-run --wait --pipe --collect \
  --property=User=lapick-deploy --property=WorkingDirectory="$PWD" \
  --property=LoadCredential=github-token:/run/lapick-credentials/github-token \
  /usr/bin/python3 scripts/deploy/lapick.py --repo lappick/laPick \
  --compose docker-compose-local.yml reconcile --service frontend
```

If you started the existing stack with a custom Compose project name, pass
that name as `COMPOSE_PROJECT_NAME` to `adopt`, the dry run, and the timer.
For the sample Nginx setup, download the public Cloudflare Origin CA root
matching your gateway's certificate, then install it with the filename the
unit expects. This public certificate lets the watcher verify HTTPS. Leave the
gateway's existing server certificate and private key in place.
[Cloudflare Origin CA roots](https://developers.cloudflare.com/ssl/origin-configuration/origin-ca/#cloudflare-origin-ca-root-certificate)

```sh
sudo install -m 0644 ./cloudflare-origin-root.pem /etc/lapick-delivery/origin-ca.pem
```

After the dry run succeeds, include these commands in the approved VM change.

```sh
sudo install -m 0644 ops/lapick-delivery/lapick-delivery.service /etc/systemd/system/
sudo install -m 0644 ops/lapick-delivery/lapick-delivery.timer /etc/systemd/system/
sudoedit /etc/systemd/system/lapick-delivery.service
```

In the installed unit, set `WorkingDirectory` to the path printed by `pwd`
at the start. Replace `/opt/lapick` in `ExecStart` with the same path and
add `--compose docker-compose-local.yml` before `reconcile`. Keep
`--service frontend --apply`. If you use a custom Compose project name, add
`Environment=COMPOSE_PROJECT_NAME=YOUR_EXISTING_PROJECT` under `[Service]`.
Then validate and enable the timer.

```sh
sudo systemd-analyze verify /etc/systemd/system/lapick-delivery.service /etc/systemd/system/lapick-delivery.timer
sudo systemctl daemon-reload
sudo systemctl enable --now lapick-delivery.timer
sudo systemctl list-timers lapick-delivery.timer
```

Finally, have the repository owner open **Settings → Secrets and variables →
Actions → Variables → New repository variable** and set
`LAPICK_VM_DELIVERY_SERVICES` to `frontend`. Approve the next stable
Frontend promotion and look for the VM result in the pipeline.
[Repository variables](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables#creating-configuration-variables-for-a-repository)

Once the watcher manages Frontend, keep manual `--build` commands targeted to services that still build on the VM. A full-stack local rebuild could replace the Frontend release image.

## What you’ll see in GitHub

- **Success.** The VM verified the running digest and health checks. GitHub records the release under `production/frontend`.
- **Failure.** The rollout failed. If the VM verified rollback, the status names the version it restored.
- **Unconfirmed.** The VM result did not reach GitHub within 20 minutes. A delayed callback can update the deployment history later. The promotion run still records the timeout.

Add one service at a time after verifying the first automatic Frontend rollout and a rollback on a disposable stack. Keep database migrations on their own approved path, since an image rollback cannot reverse a schema change. When you onboard the AI batch worker, promotion prepares its image for the next batch. The watcher reports that it ran successfully after the batch exits successfully. Run it with `python3 scripts/deploy/lapick.py --repo lappick/laPick --compose docker-compose-local.yml batch` from the same checkout.

For a local check of the watcher, run `python3 -B -m unittest discover -s scripts/deploy -v`.
