/**
 * Phase 0 Payload-First Security Test Suite Specification
 * Verifies Dirty Dozen attack vectors against Firestore security rules.
 */

export const DIRTY_DOZEN_SECURITY_CASES = [
  { id: 'DD-01', name: 'Unauthenticated read/write on accountingPeriods', expected: 'PERMISSION_DENIED' },
  { id: 'DD-02', name: 'Unverified email user attempt to create period', expected: 'PERMISSION_DENIED' },
  { id: 'DD-03', name: 'Identity spoofing: ownerId != request.auth.uid', expected: 'PERMISSION_DENIED' },
  { id: 'DD-04', name: 'Shadow field injection (isAdmin: true) on create', expected: 'PERMISSION_DENIED' },
  { id: 'DD-05', name: 'Path ID poisoning with invalid characters or >128 chars', expected: 'PERMISSION_DENIED' },
  { id: 'DD-06', name: 'Client-forged createdAt timestamp != request.time', expected: 'PERMISSION_DENIED' },
  { id: 'DD-07', name: 'Immortal field mutation (ownerId or createdAt) on update', expected: 'PERMISSION_DENIED' },
  { id: 'DD-08', name: 'Terminal state bypass (FINALIZED -> OPEN)', expected: 'PERMISSION_DENIED' },
  { id: 'DD-09', name: 'Orphaned subcollection write by non-owner on reopenRequests', expected: 'PERMISSION_DENIED' },
  { id: 'DD-10', name: 'Blanket list query scraping without ownerId filter', expected: 'PERMISSION_DENIED' },
  { id: 'DD-11', name: 'Cross-user PII read on users/{uid}/private/contact', expected: 'PERMISSION_DENIED' },
  { id: 'DD-12', name: 'Invalid array type/empty array on legalHolds.scopes', expected: 'PERMISSION_DENIED' }
] as const;
