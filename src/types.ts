export type TenantId = string;

export interface Tenant {
  id: TenantId;
  name: string;
  code: string;
  status: 'active' | 'suspended' | 'audit_hold';
  region: string;
  createdAt: string;
  schemaVersion: string;
}

export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export interface LedgerAccount {
  id: string;
  tenantId: TenantId;
  accountNumber: string;
  name: string;
  type: AccountType;
  currency: string;
  balance: number;
  isControlAccount: boolean;
  status: 'active' | 'frozen';
}

export interface JournalLine {
  accountId: string;
  accountNumber: string;
  accountName: string;
  debit: number;
  credit: number;
}

export interface JournalEntry {
  id: string;
  tenantId: TenantId;
  entryNumber: string;
  description: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  currency: string;
  status: 'posted' | 'pending_approval' | 'rejected' | 'reversed';
  postedAt: string;
  actorId: string;
  actorName: string;
  idempotencyKey: string;
  hash: string;
}

export type TransactionState = 
  | 'intent_created' 
  | 'policy_evaluated' 
  | 'sod_checked' 
  | 'pending_approval' 
  | 'authorized' 
  | 'posted' 
  | 'rejected';

export interface TransactionIntent {
  id: string;
  tenantId: TenantId;
  title: string;
  amount: number;
  currency: string;
  sourceAccount: string;
  destinationAccount: string;
  state: TransactionState;
  requestedBy: string;
  agentId?: string;
  requiredApproversCount: number;
  currentApprovals: string[];
  sodVerified: boolean;
  policyCheckPassed: boolean;
  createdAt: string;
  idempotencyKey: string;
}

export interface AuditEvent {
  eventId: string;
  tenantId: TenantId;
  actorId: string;
  actorType: 'human' | 'agent_wallet' | 'system';
  actorName: string;
  eventType: 'authorization' | 'transaction' | 'approval' | 'policy' | 'evidence' | 'ledger_post';
  resourceType: string;
  resourceId: string;
  action: string;
  outcome: 'success' | 'failure' | 'denied';
  occurredAt: string;
  correlationId: string;
  policyVersion: string;
  payloadHash: string;
  previousHash: string;
  chainValid: boolean;
}

export interface ControlObjective {
  id: string;
  code: string;
  title: string;
  description: string;
  domain: 'identity' | 'tenant' | 'governance' | 'workflow' | 'ledger' | 'evidence';
  status: 'compliant' | 'review_required' | 'non_compliant';
  lastTestedAt: string;
  evidenceReference: string;
}

export interface RolePermission {
  role: string;
  description: string;
  permissions: string[];
  userCount: number;
}
