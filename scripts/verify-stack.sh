#!/usr/bin/env bash
# scripts/verify-stack.sh — Real Stack Verification Runner
set -euo pipefail

echo "1/3 Running TypeScript typecheck (npm run lint)..."
npm run lint

echo "2/3 Running Vite production bundle check (npm run build)..."
npm run build

echo "3/3 Running FND-01..FND-06 backend reconstruction baseline tests..."
npx tsx --test tests/fnd_baseline.test.ts

echo "Verification suite completed with all real checks passing."
