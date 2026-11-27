# Fiduciary Trust Platform Core Engine: Developer Onboarding Manual
Version: 2026.11.03 | Security Classification: Restricted Fiduciary Access

Welcome to the Engineering Core. This platform is a highly regulated, high-performance LegalTech architecture engineered from a strict fiduciary standing. All development must strictly adhere to the guardrails outlined below.

## 1. Core Architecture Pillars
- **Strict Data Isolation:** B2C and B2B tenants share database compute but are relationship-locked at the schema and GraphQL entry layers.
- **Fiduciary Validation Checks:** The `TrustValidationEngine` runs mandatory validation loops on every payload to catch illegal "Doctrine of Merger" errors and tax exposure patterns before compilation.
- **Application-Layer Encryption (ALE):** PII strings (SSNs, Tax IDs) are never written in plain text. They are encrypted via `AES-256-GCM` before database injection.

## 2. Local Environment Setup
Ensure you have Docker and Node.js 18+ installed on your host machine.

```bash
# 1. Clone the master repository and run initialization setups
make setup

# 2. Boot up the local runtime environment mesh (App Pod + Postgres Container)
docker-compose up --build -d

# 3. Seed the local instance with statutory state legal rules and boundaries
npx prisma db seed
```

## 3. Mandatory Development Rules
- **No Plain-Text PII Logging:** Never print raw SSNs, Tax IDs, or client metadata blocks to `console.log()` or standard transport logs.
- **Preserve Performance Boundaries:** All equity tax-lot calculations and validation actions must process under a strict **50ms ceiling**. Use `src/metrics/PerformanceMonitor.ts` metrics hooks to audit block behaviors.
- **Regression Testing:** Any structural code update requires running `make test`. If Jest unit validations fail or drop below 100% path coverage for tax engines, CI/CD pipeline pushes will automatically abort.
