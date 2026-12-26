# Run FGC Lab on a local AWS

The Terraform in `infra/` builds the app on [AWS Emulator](https://docs.aws.amazon.com/emulator/latest/userguide/), inside Docker. You need a Docker-compatible container runtime, nothing else.

## Install a container runtime

**[Rancher Desktop](https://rancherdesktop.io/)** is recommended: Apache-2.0, free for any use including commercial. [Download](https://github.com/rancher-sandbox/rancher-desktop/releases/latest) the `.dmg` (Mac) or installer for your OS, run it, and on first launch choose the **moby (dockerd)** container engine, not containerd — the `docker` CLI below needs it. You don't need Kubernetes; leave it off or disable it later with `rdctl set --kubernetes.enabled=false`.

**[Docker Desktop](https://www.docker.com/products/docker-desktop/)** also works, but is only free for personal use and small businesses (paid above that).

Either way, confirm it's working before continuing:

```bash
docker compose version
```

## Run it

```bash
docker compose -f local/compose.yaml up --build
```

When it prints `Ready`, open https://localhost:8443. Your browser warns about the certificate, because the emulator makes its own: continue past it.

Stop it with Ctrl+C, then:

```bash
docker compose -f local/compose.yaml down
```

The emulated AWS starts empty every time and is rebuilt. What you enter in the app stays in your browser.

## What is local only

| Part | Why |
|---|---|
| `local/s3control.py` and `extra_hosts` | Terraform AWS provider 6 asks for bucket tags at an address the emulator's certificate doesn't cover |
| `local/gateway.py` | The emulator serves CloudFront on a random port |
| `var local=true` | S3 path addressing |

## Not real yet

- **No sign-in.** Once hosted, anyone with the address can open the app. Each visitor's entries stay in their own browser.
- **Never deployed to real AWS**, so moving there is unproven. Terraform state for it (an S3 backend) isn't set up.

## Tested

2026-12-24, on Linux (x86_64): builds, applies and serves https://localhost:8443. An earlier version ran on an Apple Silicon Mac with Rancher Desktop; this one has not been run on a Mac.
