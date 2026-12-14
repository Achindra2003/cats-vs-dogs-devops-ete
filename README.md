# Cats vs Dogs (devops-ete)

A small Node.js voting app with MongoDB, containerised, deployed to Kubernetes, released by GitHub Actions and monitored with Prometheus.

MCA523-5 DevOps, End Trimester Examination, Achindra Sharma (2547105).

Docker image: https://hub.docker.com/r/achindra03/cats-vs-dogs

## Layout

| Path | What it holds | Question |
|---|---|---|
| `server.js`, `server.test.js` | Application (`/`, `/vote`, `/healthz`, `/metrics`) and unit test | 3 |
| `Dockerfile` | Multi-stage build: tests first, then a non-root runtime image | 3 |
| `docker-compose.yml` | App and MongoDB, two networks, one named volume | 3 |
| `.github/workflows/ci.yml` | Install, build check and tests on every push | 3 |
| `k8s/` | Deployment, Service, ConfigMap, Secret (sample values), Job, CronJob, test manifests | 1.a, 1.b |
| `helm/cats-vs-dogs/` | Helm chart | 1.b |
| `.github/workflows/cicd.yml` | Test, build, push and deploy | 2.a |
| `monitoring/` | Prometheus, Alertmanager, Grafana, alert rules, load test | 2.b |

## Run

Tests:

```
npm ci
npm test
```

Docker Compose, at http://localhost:8097:

```
docker compose up -d --wait
```

Kubernetes (kind), at http://localhost:8095:

```
kind create cluster --config k8s/kind.yaml
kubectl apply -f k8s/configmap.yaml -f k8s/secret.yaml -f k8s/mongo.yaml
kubectl apply -f k8s/deployment.yaml -f k8s/service.yaml
```

Monitoring (Grafana on 3001, Prometheus on 19090, Alertmanager on 19093):

```
kubectl apply -k monitoring
```

The `cicd.yml` deploy jobs need a self-hosted runner labelled `ete` that can reach the cluster. The runner was temporary, for the examination.
