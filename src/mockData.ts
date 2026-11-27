import { Tenant, LedgerAccount, JournalEntry, TransactionIntent, AuditEvent, ControlObjective, RolePermission } from './types';

export const INITIAL_TENANTS: Tenant[] = [
  {
    id: 't_89f4bc21',
    name: 'Acme Corp Treasury & Autonomous Agents',
    code: 'ACM-TRX',
    status: 'active',
    region: 'us-east-1',
    createdAt: '2025-01-15T08:30:00Z',
    schemaVersion: '2.4.0'
  },
  {
    id: 't_42a991de',
    name: 'Apex AI Wallet Grid Services',
    code: 'APX-WLT',
    status: 'active',
    region: 'us-west-2',
    createdAt: '2025-02-10T11:00:00Z',
    schemaVersion: '2.4.0'
  },
  {
    id: 't_99c331fa',
    name: 'Global Fiduciary Custody Ltd',
    code: 'GFC-CST',
    status: 'active',
    region: 'eu-central-1',
    createdAt: '2025-03-01T09:15:00Z',
    schemaVersion: '2.4.0'
  }
];

export const INITIAL_ACCOUNTS: LedgerAccount[] = [
  {
    id: 'acc_101',
    tenantId: 't_89f4bc21',
    accountNumber: '1000',
    name: 'Operating Cash Reserve (Primary)',
    type: 'asset',
    currency: 'USD',
    balance: 4850000.00,
    isControlAccount: true,
    status: 'active'
  },
  {
    id: 'acc_102',
    tenantId: 't_89f4bc21',
    accountNumber: '1100',
    name: 'Agent Wallet Liquidity Pool',
    type: 'asset',
    currency: 'USD',
    balance: 1250000.50,
    isControlAccount: false,
    status: 'active'
  },
  {
    id: 'acc_201',
    tenantId: 't_89f4bc21',
    accountNumber: '2000',
    name: 'Autonomous Agent Liabilities',
    type: 'liability',
    currency: 'USD',
    balance: 850000.00,
    isControlAccount: true,
    status: 'active'
  },
  {
    id: 'acc_301',
    tenantId: 't_89f4bc21',
    accountNumber: '3000',
    name: 'Retained Fiduciary Capital',
    type: 'equity',
    currency: 'USD',
    balance: 4000000.00,
    isControlAccount: true,
    status: 'active'
  },
  {
    id: 'acc_401',
    tenantId: 't_89f4bc21',
    accountNumber: '4000',
    name: 'Agent Execution Fees Revenue',
    type: 'revenue',
    currency: 'USD',
    balance: 345000.50,
    isControlAccount: false,
    status: 'active'
  },
  {
    id: 'acc_501',
    tenantId: 't_89f4bc21',
    accountNumber: '5000',
    name: 'Smart Contract Gas & Settlement Expenses',
    type: 'expense',
    currency: 'USD',
    balance: 95000.00,
    isControlAccount: false,
    status: 'active'
  }
];

export const INITIAL_JOURNALS: JournalEntry[] = [
  {
    id: 'j_9021',
    tenantId: 't_89f4bc21',
    entryNumber: 'JE-2026-0092',
    description: 'Quarterly liquidity allocation for Autonomous Agent Swarm #4',
    lines: [
      { accountId: 'acc_102', accountNumber: '1100', accountName: 'Agent Wallet Liquidity Pool', debit: 250000.00, credit: 0 },
      { accountId: 'acc_101', accountNumber: '1000', accountName: 'Operating Cash Reserve (Primary)', debit: 0, credit: 250000.00 }
    ],
    totalDebit: 250000.00,
    totalCredit: 250000.00,
    currency: 'USD',
    status: 'posted',
    postedAt: '2026-11-26T14:22:10Z',
    actorId: 'usr_sarah_c',
    actorName: 'Sarah Chen (Treasury Head)',
    idempotencyKey: 'idem_key_9021_abc',
    hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  },
  {
    id: 'j_9022',
    tenantId: 't_89f4bc21',
    entryNumber: 'JE-2026-0093',
    description: 'Agent LLM Inference & Gas Settlement Fee Rebalance',
    lines: [
      { accountId: 'acc_501', accountNumber: '5000', accountName: 'Smart Contract Gas & Settlement Expenses', debit: 12500.25, credit: 0 },
      { accountId: 'acc_102', accountNumber: '1100', accountName: 'Agent Wallet Liquidity Pool', debit: 0, credit: 12500.25 }
    ],
    totalDebit: 12500.25,
    totalCredit: 12500.25,
    currency: 'USD',
    status: 'posted',
    postedAt: '2026-11-26T16:45:00Z',
    actorId: 'agt_alpha_v2',
    actorName: 'Agent Swarm Alpha v2.4 (Automated)',
    idempotencyKey: 'idem_key_9022_xyz',
    hash: '8f41e4649b934ca495991b7852b855e3b0c44298fc1c149afbf4c8996fb9242'
  }
];

export const INITIAL_TRANSACTION_INTENTS: TransactionIntent[] = [
  {
    id: 'tx_881a',
    tenantId: 't_89f4bc21',
    title: 'Cross-Border Fiduciary Settlement for Tier-1 Counterparty',
    amount: 150000.00,
    currency: 'USD',
    sourceAccount: '1000 - Operating Cash Reserve',
    destinationAccount: '2000 - Autonomous Agent Liabilities',
    state: 'pending_approval',
    requestedBy: 'Marcus Vance (Risk Officer)',
    agentId: 'agt_arbitrage_bot_9',
    requiredApproversCount: 2,
    currentApprovals: ['Sarah Chen (Treasury Head)'],
    sodVerified: true,
    policyCheckPassed: true,
    createdAt: '2026-11-27T09:10:00Z',
    idempotencyKey: 'idem_tx_881a_sec'
  },
  {
    id: 'tx_882b',
    tenantId: 't_89f4bc21',
    title: 'Automated Micro-Payment Sweep for Agent Task Cluster',
    amount: 8400.00,
    currency: 'USD',
    sourceAccount: '1100 - Agent Wallet Liquidity Pool',
    destinationAccount: '5000 - Smart Contract Gas',
    state: 'authorized',
    requestedBy: 'Agent Swarm Beta v1.1',
    agentId: 'agt_beta_11',
    requiredApproversCount: 1,
    currentApprovals: ['Auto-Governance Engine (Rule POL-58)'],
    sodVerified: true,
    policyCheckPassed: true,
    createdAt: '2026-11-27T08:00:00Z',
    idempotencyKey: 'idem_tx_882b_sec'
  },
  {
    id: 'tx_883c',
    tenantId: 't_89f4bc21',
    title: 'High-Value Liquidity Withdrawal without Segregation check',
    amount: 2500000.00,
    currency: 'USD',
    sourceAccount: '1000 - Operating Cash Reserve',
    destinationAccount: 'External Wallet 0x99...4C',
    state: 'rejected',
    requestedBy: 'Marcus Vance (Risk Officer)',
    requiredApproversCount: 2,
    currentApprovals: [],
    sodVerified: false,
    policyCheckPassed: false,
    createdAt: '2026-11-26T18:30:00Z',
    idempotencyKey: 'idem_tx_883c_sec'
  }
];

export const INITIAL_AUDIT_EVENTS: AuditEvent[] = [
  {
    eventId: 'evt_9910',
    tenantId: 't_89f4bc21',
    actorId: 'usr_sarah_c',
    actorType: 'human',
    actorName: 'Sarah Chen',
    eventType: 'ledger_post',
    resourceType: 'JournalEntry',
    resourceId: 'j_9021',
    action: 'POST_JOURNAL',
    outcome: 'success',
    occurredAt: '2026-11-26T14:22:10Z',
    correlationId: 'corr_8921_abc',
    policyVersion: 'v2.4.1',
    payloadHash: '7b91d2c418041a72bc1946e3e52f11c0',
    previousHash: 'd41d8cd98f00b204e9800998ecf8427e',
    chainValid: true
  },
  {
    eventId: 'evt_9911',
    tenantId: 't_89f4bc21',
    actorId: 'agt_alpha_v2',
    actorType: 'agent_wallet',
    actorName: 'Agent Swarm Alpha v2.4',
    eventType: 'transaction',
    resourceType: 'TransactionIntent',
    resourceId: 'tx_882b',
    action: 'AUTHORIZE_INTENT',
    outcome: 'success',
    occurredAt: '2026-11-27T08:00:00Z',
    correlationId: 'corr_8922_xyz',
    policyVersion: 'v2.4.1',
    payloadHash: '3a88c71b120f2e9471b0922c140188ea',
    previousHash: '7b91d2c418041a72bc1946e3e52f11c0',
    chainValid: true
  },
  {
    eventId: 'evt_9912',
    tenantId: 't_89f4bc21',
    actorId: 'usr_marcus_v',
    actorType: 'human',
    actorName: 'Marcus Vance',
    eventType: 'policy',
    resourceType: 'TransactionIntent',
    resourceId: 'tx_883c',
    action: 'EVALUATE_SOD_POLICY',
    outcome: 'denied',
    occurredAt: '2026-11-26T18:30:00Z',
    correlationId: 'corr_8923_def',
    policyVersion: 'v2.4.1',
    payloadHash: 'f4881029c118204bbcf910248811e920',
    previousHash: '3a88c71b120f2e9471b0922c140188ea',
    chainValid: true
  }
];

export const INITIAL_CONTROLS: ControlObjective[] = [
  {
    id: 'ctrl_01',
    code: 'FND-01',
    title: 'Repository Isolation & Tenancy Boundaries',
    description: 'Enforces strict logical segregation between tenant boundaries and prevents cross-tenant data access.',
    domain: 'tenant',
    status: 'compliant',
    lastTestedAt: '2026-11-27T00:00:00Z',
    evidenceReference: 'ev_ref_tenant_isolation_v2'
  },
  {
    id: 'ctrl_02',
    code: 'FND-02',
    title: 'PostgreSQL Row-Level Security (RLS) & Migrations',
    description: 'Ensures database queries automatically scope by tenant context with immutable migration history.',
    domain: 'tenant',
    status: 'compliant',
    lastTestedAt: '2026-11-27T01:15:00Z',
    evidenceReference: 'ev_ref_rls_policy_verified'
  },
  {
    id: 'ctrl_03',
    code: 'FND-03',
    title: 'Append-Only Audit Provenance & Evidence Integrity',
    description: 'Cryptographically chained audit events with SHA-256 validation to prevent tampering or record deletion.',
    domain: 'evidence',
    status: 'compliant',
    lastTestedAt: '2026-11-27T02:30:00Z',
    evidenceReference: 'ev_ref_sha256_chain_valid'
  },
  {
    id: 'ctrl_04',
    code: 'FND-04',
    title: 'Double-Entry Ledger Balancing Invariants',
    description: 'Strictly enforces sum(debits) = sum(credits) across all posted journal entries with decimal precision.',
    domain: 'ledger',
    status: 'compliant',
    lastTestedAt: '2026-11-27T03:00:00Z',
    evidenceReference: 'ev_ref_double_entry_invariant'
  },
  {
    id: 'ctrl_05',
    code: 'FND-05',
    title: 'Segregation of Duties (SoD) & Approval Workflows',
    description: 'Prevents initiators from approving their own financial intents above threshold limits.',
    domain: 'workflow',
    status: 'compliant',
    lastTestedAt: '2026-11-27T04:10:00Z',
    evidenceReference: 'ev_ref_sod_enforcement_active'
  }
];

export const INITIAL_ROLES: RolePermission[] = [
  {
    role: 'Fiduciary Admin',
    description: 'Full administrative control over tenant configuration, charter accounts, and policy overrides.',
    permissions: ['ledger:read', 'ledger:write', 'tenant:admin', 'policy:manage', 'audit:read'],
    userCount: 2
  },
  {
    role: 'Treasury Officer',
    description: 'Authorizes and posts balanced journal entries and manages liquidity pools.',
    permissions: ['ledger:read', 'ledger:write', 'transaction:approve', 'audit:read'],
    userCount: 4
  },
  {
    role: 'Autonomous Agent Controller',
    description: 'Manages programmatic wallet intents and API keys for AI agent swarms.',
    permissions: ['wallet:intent', 'ledger:read', 'agent:manage'],
    userCount: 12
  },
  {
    role: 'Compliance & Auditor',
    description: 'Read-only access to cryptographic audit logs, evidence passports, and invariant test reports.',
    permissions: ['audit:read', 'compliance:read', 'ledger:read'],
    userCount: 3
  }
];
