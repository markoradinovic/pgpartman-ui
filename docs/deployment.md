# Deployment Guide (Docker, Docker Compose & Kubernetes)

This guide covers building the `pgpartman-ui` Docker image, running the full stack locally with Docker Compose (including PostgreSQL 17 + `pg_partman`), and deploying to Kubernetes using Kustomize.

---

## 1. Building the Docker Image

The repository includes a multi-stage [Dockerfile](../Dockerfile) based on `node:24-alpine` and `pnpm`.

### Build

```bash
docker build -t pgpartman-ui:latest .
```

For a specific registry/tag (e.g., GHCR):

```bash
docker build -t ghcr.io/markoradinovic/pgpartman-ui:1.0.0 .
docker push ghcr.io/markoradinovic/pgpartman-ui:1.0.0
```

### Run Standalone Container

```bash
docker run -d \
  --name pgpartman-ui \
  -p 4000:4000 \
  -e DATABASE_URL="postgres://postgres:postgres@host.docker.internal:5432/postgres" \
  -e PARTMAN_SCHEMA="partman" \
  -e ALLOWED_HOSTS="localhost" \
  pgpartman-ui:latest
```

---

## 2. Local Stack with Docker Compose

[docker-compose.yml](../docker-compose.yml) starts:
1. **`postgres`** — PostgreSQL 17 with `postgresql-17-partman` installed and initialized (`docker/postgres/init.sql` creates the `partman` schema, enables `pg_partman`, and registers a sample `public.events` range-partitioned table).
2. **`pgpartman-ui`** — the Web UI + Express API listening on `http://localhost:4000`.

### Start

```bash
docker compose up --build
```

If you want to enable the **AI Copilot**, export or place keys in `.env` before running:

```bash
GEMINI_API_KEY=your-key docker compose up --build
```

### Stop & Reset

```bash
# Stop containers
docker compose down

# Stop containers and wipe PostgreSQL volume
docker compose down -v
```

---

## 3. Kubernetes Deployment (Kustomize)

Kubernetes manifests are organized under `k8s/`:

```text
k8s/
├── base/
│   ├── kustomization.yaml
│   ├── configmap.yaml
│   ├── secret.yaml
│   ├── deployment.yaml
│   └── service.yaml
└── overlays/
    └── production/
        ├── kustomization.yaml
        ├── ingress.yaml
        └── patch-replicas.yaml
```

### How to Customize

1. **Database & Copilot Secrets (`k8s/base/secret.yaml` or external secret manager):**
   Update `DATABASE_URL` (and optionally `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY`). For production, replace `secret.yaml` with SealedSecrets, External Secrets Operator, or a Kustomize `secretGenerator` from an untracked `.env` file.
2. **Environment & SSR Allowed Hosts (`k8s/base/configmap.yaml`):**
   - Set `PARTMAN_SCHEMA` if `pg_partman` is installed in a non-default schema.
   - Set `ALLOWED_HOSTS` (comma-separated) to match your Ingress domain (e.g., `pgpartman.example.com`) so Angular SSR accepts requests for that host.
3. **Image Tag & Replicas (`k8s/overlays/production/kustomization.yaml`):**
   Update `images[0].newTag` to your pushed image tag and adjust `k8s/overlays/production/patch-replicas.yaml`.
4. **Ingress Host & TLS (`k8s/overlays/production/ingress.yaml`):**
   Update `rules[0].host` (and add `tls:` if using cert-manager / HTTPS). Note `proxy-read-timeout: '300'` is included for long-running synchronous `partition_data_proc` / `undo_partition_proc` batches.

### Preview & Apply

```bash
# Preview rendered manifests
kubectl kustomize k8s/overlays/production

# Create namespace (if using production overlay) and deploy
kubectl create namespace pgpartman-ui --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -k k8s/overlays/production
```
