#!/usr/bin/env bash
# scripts/prod-deploy.sh — Fail-Closed Production Deployment Gate
set -euo pipefail

: "${ECR_REGISTRY:?ECR_REGISTRY must be configured before deployment}"
: "${DATABASE_URL:?DATABASE_URL must be configured before applying migrations}"
: "${K8S_NAMESPACE:?K8S_NAMESPACE must be configured}"

echo "Running mandatory verification checks before deployment..."
npm run lint
npm run build
npx tsx --test tests/fnd_baseline.test.ts

echo "All automated pre-deploy gates passed. Execute container push and rollout against configured cluster."
