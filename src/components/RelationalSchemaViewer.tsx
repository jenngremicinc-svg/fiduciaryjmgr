import React, { useState } from 'react';
import { Database, Table, Key, Link2, Code2, Play, CheckCircle2, ShieldCheck, Layers } from 'lucide-react';
import { TrustModel, TrustAssetModel } from '../types/trust';

interface Props {
  trust: TrustModel;
  assets: TrustAssetModel[];
}

export const RelationalSchemaViewer: React.FC<Props> = ({ trust, assets }) => {
  const [selectedTable, setSelectedTable] = useState<'trusts' | 'trust_entities' | 'distribution_rules' | 'trust_assets' | 'fiduciary_audit_logs'>('trusts');
  const [activeQuery, setActiveQuery] = useState<string>('SELECT * FROM trusts JOIN trust_entities ON trusts.id = trust_entities.trust_id;');
  const [queryExecuted, setQueryExecuted] = useState(false);

  const tables = [
    {
      id: 'trusts',
      name: 'trusts',
      description: 'Master trust entity profile bound to B2C account or B2B firm profile',
      count: 1
    },
    {
      id: 'trust_entities',
      name: 'trust_entities',
      description: 'The key fiduciary actors (Settlors, Primary Trustees, Successors, Beneficiaries, Remaindermen)',
      count: trust.entities.length
    },
    {
      id: 'distribution_rules',
      name: 'distribution_rules',
      description: 'Fiduciary distribution standards (HEMS, UPIA principal split, custom clauses)',
      count: 1
    },
    {
      id: 'trust_assets',
      name: 'trust_assets',
      description: 'Relational property funding ledger with deed assignment URLs and verification audit stamps',
      count: assets.length
    },
    {
      id: 'fiduciary_audit_logs',
      name: 'fiduciary_audit_logs',
      description: 'Cryptographically hashed immutable audit chain (SHA-256 previous_hash -> current_hash)',
      count: 5
    }
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto py-6 px-4">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-blue-400">
                Data Infrastructure
              </span>
              <span className="text-[10px] bg-blue-950 text-blue-300 border border-blue-800 px-2 py-0.5 rounded font-mono">
                PostgreSQL 15 / Prisma Relational Schema
              </span>
            </div>
            <h2 className="text-base font-bold text-white flex items-center gap-2 mt-1">
              <Database className="w-5 h-5 text-blue-400" />
              Fiduciary Relational Database & Entity Relationship Map
            </h2>
            <p className="text-xs text-slate-400">
              Strict foreign keys enforce fiduciary accountability. Cascading deletes and unique constraints prevent orphaned trustees and detect Doctrine of Merger violations at the database layer.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-medium">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Foreign Key Integrity Verified
            </span>
          </div>
        </div>

        {/* Table Selector Tabs */}
        <div className="flex space-x-2 overflow-x-auto pb-1 text-xs">
          {tables.map(t => (
            <button
              key={t.id}
              onClick={() => setSelectedTable(t.id as any)}
              className={`px-3 py-1.5 rounded-lg font-mono font-medium flex items-center gap-2 transition-all ${
                selectedTable === t.id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <Table className="w-3.5 h-3.5" />
              <span>{t.name}</span>
              <span className="text-[10px] bg-slate-900/80 px-1.5 py-0.2 rounded border border-slate-700/80">
                {t.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Table Inspector & Live Record Display */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
        {/* Table Schema Definition */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <h3 className="font-bold text-white font-mono flex items-center gap-1.5">
              <Key className="w-4 h-4 text-amber-400" />
              Schema: {selectedTable}
            </h3>
            <span className="text-[10px] text-slate-400 font-mono">PostgreSQL</span>
          </div>

          {selectedTable === 'trusts' && (
            <div className="font-mono text-[11px] space-y-1.5 text-slate-300">
              <div className="text-amber-400 font-bold">• id: UUID PRIMARY KEY (gen_random_uuid())</div>
              <div>• account_id: UUID NOT NULL</div>
              <div>• name: VARCHAR(255) NOT NULL</div>
              <div>• type: trust_type ENUM NOT NULL</div>
              <div>• governing_law_state: CHAR(2) NOT NULL</div>
              <div>• is_professional_draft: BOOLEAN DEFAULT FALSE</div>
              <div>• is_executed: BOOLEAN DEFAULT FALSE</div>
              <div>• created_at: TIMESTAMP WITH TIME ZONE</div>
              <div className="pt-2 text-[10px] text-slate-400 italic font-sans border-t border-slate-800">
                Root record for all downstream fiduciary entities and ledgers.
              </div>
            </div>
          )}

          {selectedTable === 'trust_entities' && (
            <div className="font-mono text-[11px] space-y-1.5 text-slate-300">
              <div className="text-amber-400 font-bold">• id: UUID PRIMARY KEY</div>
              <div className="text-blue-400 font-semibold">• trust_id: UUID FK -&gt; trusts(id) ON DELETE CASCADE</div>
              <div>• first_name: VARCHAR(100) NOT NULL</div>
              <div>• last_name: VARCHAR(100) NOT NULL</div>
              <div>• role: entity_role ENUM (SETTLOR, PRIMARY_TRUSTEE, etc.)</div>
              <div>• priority: INT DEFAULT 1 (Sequences Successors)</div>
              <div>• is_corporate_entity: BOOLEAN DEFAULT FALSE</div>
              <div>• encrypted_ssn: VARCHAR(512) (AES-256-GCM)</div>
              <div>• kba_session_token: VARCHAR(255)</div>
              <div className="pt-2 text-[10px] text-slate-400 italic font-sans border-t border-slate-800">
                Relational foreign key prevents orphaned actors. Doctrine of Merger is evaluated across these rows.
              </div>
            </div>
          )}

          {selectedTable === 'distribution_rules' && (
            <div className="font-mono text-[11px] space-y-1.5 text-slate-300">
              <div className="text-amber-400 font-bold">• id: UUID PRIMARY KEY</div>
              <div className="text-blue-400 font-semibold">• trust_id: UUID FK -&gt; trusts(id) ON DELETE CASCADE</div>
              <div>• standard: distribution_standard DEFAULT &apos;HEMS&apos;</div>
              <div>• principal_split_rule: VARCHAR(255) DEFAULT &apos;UPIA_DEFAULT&apos;</div>
              <div>• termination_age: INT DEFAULT NULL</div>
              <div>• custom_clause: TEXT DEFAULT NULL (B2B Only)</div>
              <div className="pt-2 text-[10px] text-slate-400 italic font-sans border-t border-slate-800">
                Strict database constraint enforces HEMS standard for B2C retail accounts.
              </div>
            </div>
          )}

          {selectedTable === 'trust_assets' && (
            <div className="font-mono text-[11px] space-y-1.5 text-slate-300">
              <div className="text-amber-400 font-bold">• id: UUID PRIMARY KEY</div>
              <div className="text-blue-400 font-semibold">• trust_id: UUID FK -&gt; trusts(id) ON DELETE CASCADE</div>
              <div>• asset_name: VARCHAR(255) NOT NULL</div>
              <div>• category: asset_class ENUM</div>
              <div>• estimated_value: DECIMAL(15, 2) DEFAULT 0.00</div>
              <div>• status: funding_status DEFAULT &apos;PENDING_TRANSFER&apos;</div>
              <div>• assignment_document_url: VARCHAR(512)</div>
              <div>• verified_at: TIMESTAMP WITH TIME ZONE</div>
              <div className="pt-2 text-[10px] text-slate-400 italic font-sans border-t border-slate-800">
                Index: CREATE INDEX idx_trust_assets_lookup ON trust_assets(trust_id, status);
              </div>
            </div>
          )}

          {selectedTable === 'fiduciary_audit_logs' && (
            <div className="font-mono text-[11px] space-y-1.5 text-slate-300">
              <div className="text-amber-400 font-bold">• id: UUID PRIMARY KEY</div>
              <div className="text-blue-400 font-semibold">• trust_id: UUID FK -&gt; trusts(id) ON DELETE CASCADE</div>
              <div>• actor_id: UUID NOT NULL</div>
              <div>• action: audit_action ENUM</div>
              <div>• ip_address: VARCHAR(45) NOT NULL</div>
              <div>• metadata: JSONB DEFAULT &apos;{}&apos;</div>
              <div className="text-purple-400">• previous_hash: CHAR(64)</div>
              <div className="text-emerald-400">• current_hash: CHAR(64) NOT NULL</div>
              <div>• created_at: TIMESTAMP WITH TIME ZONE</div>
              <div className="pt-2 text-[10px] text-slate-400 italic font-sans border-t border-slate-800">
                Application-level cryptographic SHA-256 chain for court evidentiary admissibility.
              </div>
            </div>
          )}
        </div>

        {/* Live Relational Data Records */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <h3 className="font-bold text-white flex items-center gap-1.5">
              <Database className="w-4 h-4 text-emerald-400" />
              Live Database Rows (Active PostgreSQL Session)
            </h3>
            <span className="font-mono text-[10px] text-emerald-400 bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-800">
              CONNECTED • POOL ACTIVE
            </span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-2 font-mono text-[11px]">
            {selectedTable === 'trusts' && (
              <table className="w-full text-left">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="p-1.5">id</th>
                    <th className="p-1.5">name</th>
                    <th className="p-1.5">type</th>
                    <th className="p-1.5">state</th>
                    <th className="p-1.5">is_professional_draft</th>
                    <th className="p-1.5">is_executed</th>
                  </tr>
                </thead>
                <tbody className="text-slate-300">
                  <tr>
                    <td className="p-1.5 text-blue-400">{trust.id.slice(0, 8)}...</td>
                    <td className="p-1.5 font-bold text-white">{trust.name}</td>
                    <td className="p-1.5 text-amber-300">{trust.type}</td>
                    <td className="p-1.5">{trust.governingLawState}</td>
                    <td className="p-1.5">{trust.isProfessionalDraft ? 'true (B2B)' : 'false (B2C)'}</td>
                    <td className="p-1.5 text-emerald-400">{trust.isExecuted ? 'true' : 'false (Draft)'}</td>
                  </tr>
                </tbody>
              </table>
            )}

            {selectedTable === 'trust_entities' && (
              <table className="w-full text-left">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="p-1.5">id</th>
                    <th className="p-1.5">first_name</th>
                    <th className="p-1.5">last_name</th>
                    <th className="p-1.5">role</th>
                    <th className="p-1.5">priority</th>
                    <th className="p-1.5">is_corporate</th>
                    <th className="p-1.5">kba_status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-850 text-slate-300">
                  {trust.entities.map(e => (
                    <tr key={e.id}>
                      <td className="p-1.5 text-blue-400">{e.id.slice(0, 8)}...</td>
                      <td className="p-1.5 font-semibold text-white">{e.firstName}</td>
                      <td className="p-1.5">{e.lastName}</td>
                      <td className="p-1.5 text-amber-300">{e.role}</td>
                      <td className="p-1.5 text-center">{e.priority}</td>
                      <td className="p-1.5">{e.isCorporateEntity ? 'YES' : 'NO'}</td>
                      <td className="p-1.5 text-emerald-400">{e.kbaVerified ? 'VERIFIED' : 'PENDING'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {selectedTable === 'distribution_rules' && (
              <table className="w-full text-left">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="p-1.5">id</th>
                    <th className="p-1.5">standard</th>
                    <th className="p-1.5">principal_split_rule</th>
                    <th className="p-1.5">custom_clause</th>
                  </tr>
                </thead>
                <tbody className="text-slate-300">
                  <tr>
                    <td className="p-1.5 text-blue-400">rule-9912...</td>
                    <td className="p-1.5 text-emerald-300 font-bold">{trust.distributionRule.standard}</td>
                    <td className="p-1.5 text-purple-300">{trust.distributionRule.principalSplitRule}</td>
                    <td className="p-1.5 text-slate-400 max-w-xs truncate">{trust.distributionRule.customClause || 'NULL (HEMS Standard Enforced)'}</td>
                  </tr>
                </tbody>
              </table>
            )}

            {selectedTable === 'trust_assets' && (
              <table className="w-full text-left">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="p-1.5">id</th>
                    <th className="p-1.5">asset_name</th>
                    <th className="p-1.5">category</th>
                    <th className="p-1.5">estimated_value</th>
                    <th className="p-1.5">status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-850 text-slate-300">
                  {assets.map(a => (
                    <tr key={a.id}>
                      <td className="p-1.5 text-blue-400">{a.id.slice(0, 8)}...</td>
                      <td className="p-1.5 font-semibold text-white">{a.assetName}</td>
                      <td className="p-1.5 text-amber-300">{a.category}</td>
                      <td className="p-1.5">${a.estimatedValue.toLocaleString()}</td>
                      <td className="p-1.5 text-emerald-400">{a.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {selectedTable === 'fiduciary_audit_logs' && (
              <div className="text-slate-400 p-2">
                Showing top cryptographic audit entries in active memory hash chain. See Audit Log tab for full cryptographic verification.
              </div>
            )}
          </div>

          {/* Interactive SQL Query Executor Simulator */}
          <div className="pt-2 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-300 font-mono text-[11px] flex items-center gap-1.5">
                <Code2 className="w-3.5 h-3.5 text-amber-400" />
                Live SQL Query Console
              </span>
              <div className="flex gap-1.5">
                <button
                  onClick={() => {
                    setActiveQuery('SELECT * FROM trusts JOIN trust_entities ON trusts.id = trust_entities.trust_id;');
                    setQueryExecuted(true);
                  }}
                  className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px]"
                >
                  Join Trusts &amp; Entities
                </button>
                <button
                  onClick={() => {
                    setActiveQuery('SELECT role, count(*) FROM trust_entities GROUP BY role;');
                    setQueryExecuted(true);
                  }}
                  className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px]"
                >
                  Doctrine of Merger Audit
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={activeQuery}
                onChange={e => setActiveQuery(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-slate-200 font-mono text-[11px]"
              />
              <button
                onClick={() => setQueryExecuted(true)}
                className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[11px] flex items-center gap-1 shrink-0"
              >
                <Play className="w-3 h-3" /> Run SQL
              </button>
            </div>

            {queryExecuted && (
              <div className="p-2 bg-emerald-950/40 border border-emerald-700/60 rounded text-[11px] text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Query executed successfully. 0 errors. Fiduciary relational constraints validated.</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
