/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 FND-04 Append-Only Fiduciary Audit Logger & SHA-256 Chain Verification
 */

import { FiduciaryAuditLogEntry, AuditAction } from '../types/trust';

const GENESIS_HASH = '0'.repeat(64);

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalize(obj[k])}`).join(',')}}`;
}

async function sha256Hex(message: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

async function computeBlockDigest(entry: {
  trustId: string;
  actorId: string;
  action: AuditAction;
  metadata: Record<string, unknown>;
  previousHash: string;
  createdAt: string;
}): Promise<string> {
  const payload = canonicalize({
    trustId: entry.trustId,
    actorId: entry.actorId,
    action: entry.action,
    metadata: entry.metadata,
    previousHash: entry.previousHash,
    createdAt: entry.createdAt
  });
  return sha256Hex(payload);
}

const INITIAL_SEED_SPECS: Array<{
  id: string;
  trustId: string;
  actorId: string;
  actorName: string;
  action: AuditAction;
  ipAddress: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}> = [
  {
    id: 'log-001',
    trustId: 'trust-sterling-01',
    actorId: 'usr-arthur-settlor',
    actorName: 'Arthur Sterling (Settlor)',
    action: 'TRUST_CREATED',
    ipAddress: '192.168.1.104',
    metadata: {
      trustName: 'The Sterling Family Dynasty Trust',
      governingState: 'CA',
      tenancy: 'B2B_PROFESSIONAL'
    },
    createdAt: '2026-01-15T09:30:00.000Z'
  },
  {
    id: 'log-002',
    trustId: 'trust-sterling-01',
    actorId: 'usr-fiduciary-counsel',
    actorName: 'Marcus Vance, Esq. (Legal Counsel)',
    action: 'CLAUSE_OVERRIDDEN',
    ipAddress: '198.51.100.22',
    metadata: {
      clause: 'ARTICLE_VI_STATUTORY_POWERS',
      reason: 'Injected custom corporate directed trustee powers under B2B override protocol'
    },
    createdAt: '2026-01-15T10:15:22.000Z'
  },
  {
    id: 'log-003',
    trustId: 'trust-sterling-01',
    actorId: 'sys-kba-gateway',
    actorName: 'Knowledge-Based Authentication (KBA) Broker',
    action: 'SIGNING_INITIATED',
    ipAddress: '10.0.4.15',
    metadata: {
      targetActor: 'Eleanor Sterling Vance',
      kbaScore: 'PASS_100_PERCENT'
    },
    createdAt: '2026-01-15T11:45:00.000Z'
  },
  {
    id: 'log-004',
    trustId: 'trust-sterling-01',
    actorId: 'webhook-esign-provider',
    actorName: 'DocuSign / HelloSign Webhook Router',
    action: 'SIGNING_COMPLETED',
    ipAddress: '54.240.196.18',
    metadata: {
      envelopeId: 'env-9921-ca-88301',
      hmacSignatureVerified: true,
      partiesExecuted: ['Arthur Sterling', 'Eleanor Sterling Vance']
    },
    createdAt: '2026-01-15T14:20:10.000Z'
  },
  {
    id: 'log-005',
    trustId: 'trust-sterling-01',
    actorId: 'usr-fiduciary-counsel',
    actorName: 'Marcus Vance, Esq.',
    action: 'ASSET_VERIFIED',
    ipAddress: '198.51.100.22',
    metadata: {
      assetName: 'Commercial Office Suite 400',
      county: 'San Francisco County Assessor-Recorder',
      recordedDocNum: 'DOC-2026-0049219',
      reassessmentExemption: 'Proposition 19 / Intergenerational Transfer'
    },
    createdAt: '2026-01-16T16:00:00.000Z'
  }
];

export type DurableAuditSink = (entry: FiduciaryAuditLogEntry) => Promise<void>;

export class FiduciaryAuditLogger {
  private static auditLogs: FiduciaryAuditLogEntry[] = [];
  private static initializedPromise: Promise<void> | null = null;
  private static sequenceCounter = 0;
  private static durableSinks: DurableAuditSink[] = [];

  private static async ensureSeeded(): Promise<void> {
    if (this.auditLogs.length > 0) return;
    if (!this.initializedPromise) {
      this.initializedPromise = (async () => {
        let prevHash = GENESIS_HASH;
        for (const seed of INITIAL_SEED_SPECS) {
          const currentHash = await computeBlockDigest({
            trustId: seed.trustId,
            actorId: seed.actorId,
            action: seed.action,
            metadata: seed.metadata,
            previousHash: prevHash,
            createdAt: seed.createdAt
          });
          const entry: FiduciaryAuditLogEntry = Object.freeze({
            id: seed.id,
            trustId: seed.trustId,
            actorId: seed.actorId,
            actorName: seed.actorName,
            action: seed.action,
            ipAddress: seed.ipAddress,
            metadata: Object.freeze({ ...seed.metadata }),
            previousHash: prevHash,
            currentHash,
            createdAt: seed.createdAt
          });
          this.auditLogs.push(entry);
          this.sequenceCounter += 1;
          prevHash = currentHash;
        }
      })();
    }
    await this.initializedPromise;
  }

  public static registerDurableSink(sink: DurableAuditSink): () => void {
    this.durableSinks.push(sink);
    return () => {
      this.durableSinks = this.durableSinks.filter(s => s !== sink);
    };
  }

  public static resetForTests(): void {
    this.auditLogs = [];
    this.sequenceCounter = 0;
    this.initializedPromise = Promise.resolve();
  }

  /**
   * Test-only helper to verify tamper detection catches silent payload edits.
   */
  public static unsafeTamperForTest(index: number, newMetadata: Record<string, unknown>): void {
    const existing = this.auditLogs[index];
    if (!existing) return;
    this.auditLogs[index] = {
      ...existing,
      metadata: newMetadata
    };
  }

  public static getLogs(): FiduciaryAuditLogEntry[] {
    return this.auditLogs.map(entry => ({
      ...entry,
      metadata: { ...entry.metadata }
    }));
  }

  public static async getLogsAsync(): Promise<FiduciaryAuditLogEntry[]> {
    await this.ensureSeeded();
    return this.getLogs();
  }

  /**
   * Appends a cryptographically chained, tamper-evident history entry.
   */
  public static async recordLog(params: {
    trustId: string;
    actorId: string;
    actorName: string;
    action: AuditAction;
    ipAddress?: string;
    metadata: Record<string, any>;
  }): Promise<FiduciaryAuditLogEntry> {
    await this.ensureSeeded();

    const lastLog = this.auditLogs[this.auditLogs.length - 1];
    const previousHash = lastLog ? lastLog.currentHash : GENESIS_HASH;
    const createdAt = new Date().toISOString();
    const sequence = ++this.sequenceCounter;
    const safeMetadata = { ...params.metadata };

    const currentHash = await computeBlockDigest({
      trustId: params.trustId,
      actorId: params.actorId,
      action: params.action,
      metadata: safeMetadata,
      previousHash,
      createdAt
    });

    const newEntry: FiduciaryAuditLogEntry = Object.freeze({
      id: `log-${String(sequence).padStart(4, '0')}-${currentHash.slice(0, 8)}`,
      trustId: params.trustId,
      actorId: params.actorId,
      actorName: params.actorName,
      action: params.action,
      ipAddress: params.ipAddress || '127.0.0.1 (Authenticated Client)',
      metadata: Object.freeze(safeMetadata),
      previousHash,
      currentHash,
      createdAt
    });

    this.auditLogs.push(newEntry);

    for (const sink of this.durableSinks) {
      await sink(newEntry);
    }

    return newEntry;
  }

  /**
   * High-level logger method for domain engines and transaction interceptors.
   */
  public static async logEvent(params: {
    trustId: string;
    action: AuditAction;
    performedBy: string;
    pillar?: string;
    details: string;
    ipAddress?: string;
  }): Promise<FiduciaryAuditLogEntry> {
    return this.recordLog({
      trustId: params.trustId,
      actorId: params.performedBy.toLowerCase().replace(/[^a-z0-9]/g, '-'),
      actorName: params.performedBy,
      action: params.action,
      ipAddress: params.ipAddress,
      metadata: {
        pillar: params.pillar,
        details: params.details
      }
    });
  }

  /**
   * Synchronous link-continuity check (preserved for backward compatibility).
   */
  public static verifyChainIntegrity(): { isValid: boolean; brokenAtLogId?: string } {
    for (let i = 1; i < this.auditLogs.length; i++) {
      const prev = this.auditLogs[i - 1];
      const curr = this.auditLogs[i];

      if (curr.previousHash !== prev.currentHash) {
        return { isValid: false, brokenAtLogId: curr.id };
      }
    }
    return { isValid: true };
  }

  /**
   * Full cryptographic verification recomputing SHA-256 digests and checking chain linkage.
   */
  public static async verifyChainIntegrityAsync(): Promise<{
    isValid: boolean;
    checkedCount: number;
    brokenAtLogId?: string;
    reason?: string;
  }> {
    await this.ensureSeeded();

    let expectedPrevious = GENESIS_HASH;
    for (const entry of this.auditLogs) {
      if (entry.previousHash !== expectedPrevious) {
        return {
          isValid: false,
          checkedCount: this.auditLogs.length,
          brokenAtLogId: entry.id,
          reason: 'Previous hash link mismatch.'
        };
      }

      const recomputed = await computeBlockDigest({
        trustId: entry.trustId,
        actorId: entry.actorId,
        action: entry.action,
        metadata: entry.metadata,
        previousHash: entry.previousHash,
        createdAt: entry.createdAt
      });

      if (recomputed !== entry.currentHash) {
        return {
          isValid: false,
          checkedCount: this.auditLogs.length,
          brokenAtLogId: entry.id,
          reason: 'SHA-256 payload digest mismatch (tampered entry content).'
        };
      }

      expectedPrevious = entry.currentHash;
    }

    return { isValid: true, checkedCount: this.auditLogs.length };
  }
}
