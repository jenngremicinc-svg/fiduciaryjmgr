# SOC 2 TYPE II SECURITY ARCHITECTURE BRIEF: FIDUCIARY ENGINE
Document ID: SEC-ARCH-2026-V9 | Classification: Public/Auditor Review

## 1. Network Perimeter & Data Segregation
The platform operates a zero-trust multi-tenant network topology enforced via Amazon EKS Network Policies and strict PostgreSQL logical isolation. Tenant environments share database compute but are cryptographically partitioned. Cross-tenant row querying is blocked at the GraphQL layer using session contexts bound to signed, non-forgeable JWT tokens.

## 2. Cryptographic Key Management & Storage Security
- **Application-Layer Encryption (ALE):** High-risk personal identifiers (SSNs, Tax IDs, Account Numbers) undergo AES-256-GCM encryption in memory before database persistence.
- **Hardware Vaulting:** Master symmetric encryption keys are stored within AWS Secrets Manager and rotated programmatically every 90 days via serverless Lambda execution routines. 
- **Volatile RAM Hydration:** Cryptographic seeds are pulled from the HSM directly into process memory at container boot. No plain-text production keys exist on persistent system storage or disk logs.

## 3. Append-Only Fiduciary Audit Trails
All state changes, PII lookups, and financial asset balance sync operations generate an append-only ledger record via our `FiduciaryAuditLogger`. Every row incorporates a HMAC SHA-256 validation hash string that cryptographically embeds the preceding entry's hash block. Any unauthorized baseline deletion or row alteration breaks the chaining signature, instantly triggering system-wide intrusion alerts.
