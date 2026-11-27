# Fiduciary Backend Integrator — Component Manifest

Archive inventory decision manifest. This is a triage artifact, not implementation or deployment authorization.

## Decision counts

- **REVIEW:** 48
- **REJECT:** 2
- **REBUILD:** 8
- **REUSE:** 45

## Critical triage

- **REJECT — scripts/prod-deploy.sh**: Deployment script reports success despite commented/inactive deployment commands.
- **REJECT — scripts/verify-stack.sh**: False-positive verification script; prints success without real checks.
- **REBUILD — src/controllers/StripeWebhookController.ts**: Hard-coded secret and weak verification concerns; rebuild secure webhook handling.
- **REBUILD — src/db/schema.ts**: Ledger schema defects: malformed currency column; JS float math/tolerance; review FK/RLS/delete controls.
- **REBUILD — src/services/accountingEngine.ts**: Financial calculations/posting must be rebuilt with fixed-point/decimal arithmetic and validated posting controls.
- **REBUILD — src/services/fiduciaryAuditLogger.ts**: Review identified in-memory audit storage; rebuild persistent append-only evidence.
- **REBUILD — src/services/ledgerService.ts**: Rebuild against authoritative PostgreSQL with idempotency, transactionality and immutability.
- **REBUILD — src/services/signingWebhookService.ts**: Hard-coded secret/simulated paths reported; secure provider verification and replay/idempotency controls required.

## Rules

- REUSE: candidate only; review and test before integration.
- REBUILD: unsuitable for direct reuse in its present form; replacement required.
- REVIEW: inspect before a decision.
- REJECT: do not use in the reconstruction as supplied.
- TEST: reserved for explicit test-only material.

No source files were modified by this review.
