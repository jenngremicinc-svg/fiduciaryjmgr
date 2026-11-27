# Security Specification — Fiduciary Core Firestore Rules (Phase 0 TDD)

## 1. Data Invariants
1. **Identity Ownership**: Every `accountingPeriods/{periodId}`, `reopenRequests/{requestId}`, and `legalHolds/{holdId}` record MUST contain `ownerId == request.auth.uid`, immutable after creation.
2. **Email Verification**: All mutations require `request.auth != null && request.auth.token.email_verified == true`.
3. **PII Isolation**: User email is isolated under `users/{userId}/private/{docId}` and readable/writable only by the matching verified owner or verified admin.
4. **Master Gate Sync**: Subcollection `accountingPeriods/{periodId}/reopenRequests/{requestId}` MUST verify parent ownership via `get(/databases/$(database)/documents/accountingPeriods/$(periodId)).data.ownerId == request.auth.uid`.
5. **Terminal State Locking**: Once an `AccountingPeriod` reaches `FINALIZED` or a `LegalHold` reaches `RELEASED`, or a `PeriodReopenRequest` reaches `APPROVED`/`DENIED`, normal updates are blocked (except explicit admin correction).
6. **Temporal Integrity**: `createdAt == request.time` on create and remains immutable on update; `updatedAt == request.time` on create and update.
7. **Shadow Field & Type Rejection**: All writes use `keys().hasAll(...) && keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update, with strict string `.size()` and regex ID checks.

## 2. The "Dirty Dozen" Attack Payloads (All Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: `request.auth == null` attempting `get` or `create` on `/accountingPeriods/p1`.
2. **Unverified Email Mutation**: `request.auth.token.email_verified == false` attempting `create` on `/accountingPeriods/p1`.
3. **Identity Spoofing on Create**: User A (`uid: "userA"`) creating `/accountingPeriods/p1` with `ownerId: "userB"`.
4. **Shadow/Ghost Field Injection**: Creating `/accountingPeriods/p1` with valid fields plus unexpected `isAdmin: true`.
5. **Path ID Poisoning**: Creating `/accountingPeriods/bad$$id!with_invalid_chars` or 500-char ID.
6. **Timestamp Spoofing**: Creating `/accountingPeriods/p1` with client-supplied `createdAt` not equal to `request.time`.
7. **Immortal Field Mutation**: Updating `/accountingPeriods/p1` to change `ownerId` or `createdAt`.
8. **Terminal State Bypass**: Updating a `FINALIZED` accounting period back to `OPEN`.
9. **Unauthorized Subcollection Orphan Write**: User B creating `/accountingPeriods/p1/reopenRequests/r1` when `p1` belongs to User A.
10. **Blanket List Query Scraping**: Executing an unfiltered `list` query without matching `resource.data.ownerId == request.auth.uid`.
11. **PII Cross-Tenant Read**: User B reading `/users/userA/private/contact`.
12. **Unbounded/Type-Invalid Array Injection**: Creating `/legalHolds/h1` with `scopes: []` or 25 elements or non-string element `[123]`.
