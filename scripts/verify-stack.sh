#!/usr/bin/env bash
# scripts/verify-stack.sh — Real Stack Verification Runner
set -euo pipefail

echo "1/4 Running TypeScript typecheck (npm run lint)..."
npm run lint

echo "2/4 Running Vite production bundle check (npm run build)..."
npm run build

echo "3/4 Linting Firestore security rules..."
npx eslint firestore.rules

echo "4/4 Running full automated test suite (npm test)..."
npm test

echo "Verification suite completed with all real checks passing."
