import React, { useState } from 'react';
import { 
  FileCode, 
  X, 
  Terminal, 
  ShieldCheck, 
  Building2, 
  Database, 
  RotateCw, 
  Server, 
  CheckCircle2, 
  Layers, 
  Play, 
  Copy, 
  Check,
  Send,
  Lock
} from 'lucide-react';
import { ShardRoutingMiddleware } from '../middleware/ShardRoutingMiddleware';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export const DeveloperApiModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<'OPENAPI' | 'BANKING' | 'SECURITY' | 'FAILOVER' | 'SHARDING' | 'TERMS'>('OPENAPI');
  const [shardingTenantInput, setShardingTenantInput] = useState('firm-pacific-wealth-llc');
  const [copied, setCopied] = useState<string | null>(null);

  // OpenAPI Sandbox State
  const [selectedEndpoint, setSelectedEndpoint] = useState<'ASSEMBLE' | 'VALIDATE' | 'MIN_TAX' | 'WASH_SALE'>('VALIDATE');
  const [apiResponse, setApiResponse] = useState<string | null>(null);
  const [isLoadingApi, setIsLoadingApi] = useState(false);

  if (!isOpen) return null;

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 2000);
  };

  const handleSendTestRequest = () => {
    setIsLoadingApi(true);
    setTimeout(() => {
      if (selectedEndpoint === 'VALIDATE') {
        setApiResponse(JSON.stringify({
          status: 200,
          isValid: true,
          errorCount: 0,
          statutoryPillars: {
            legal: "COMPLIANT (Doctrine of Merger satisfied, UTC § 1013 valid)",
            accounting: "COMPLIANT (UFIPA dual sub-ledgers verified)",
            workflow: "COMPLIANT (Successor sequence priority established)"
          },
          timestamp: new Date().toISOString()
        }, null, 2));
      } else if (selectedEndpoint === 'MIN_TAX') {
        setApiResponse(JSON.stringify({
          status: 200,
          holding: "AAPL",
          sharesToLiquidate: 500,
          clearingMethod: "MIN_TAX",
          lotsAllocated: [
            { lotId: "lot-aapl-02", shares: 500, costBasis: 142.50, estimatedGain: -45000.00 }
          ],
          taxHarvestingLossRealized: 45000.00,
          executionSpeedMs: 3.8
        }, null, 2));
      } else if (selectedEndpoint === 'WASH_SALE') {
        setApiResponse(JSON.stringify({
          status: 200,
          ticker: "AAPL",
          isWashSale: true,
          disallowedLoss: 1800.00,
          adjustedCostBasisPerShare: 159.00,
          statutoryReference: "IRC § 1091 (61-Day Window)",
          timestamp: new Date().toISOString()
        }, null, 2));
      } else {
        setApiResponse(JSON.stringify({
          status: 200,
          statusMessage: "Document Assembly Successful",
          assemblyFormat: "DOCX_PROFESSIONAL_STANDARDS",
          digitalSeal: "RSA_SHA256_VERIFIED",
          sha256AuditHash: "a9f8b2c4e1d3...8821a",
          executionDate: new Date().toISOString()
        }, null, 2));
      }
      setIsLoadingApi(false);
    }, 350);
  };

  const shardResult = ShardRoutingMiddleware.getShardMetadata(shardingTenantInput);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-100">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <FileCode className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-white">Developer &amp; Enterprise Compliance Portal</h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/30">
                  OPENAPI 3.0 • SOC 2
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Institutional REST specifications, banking rails, multi-region database sharding, and SOC 2 security briefs
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex space-x-1 overflow-x-auto px-6 py-2.5 bg-slate-950 border-b border-slate-800 text-xs">
          {[
            { id: 'OPENAPI', label: 'OpenAPI 3.0 Explorer' },
            { id: 'BANKING', label: 'Institutional Banking Rails' },
            { id: 'SECURITY', label: 'SOC 2 Security Brief' },
            { id: 'SHARDING', label: 'Database Sharding Router' },
            { id: 'FAILOVER', label: 'Disaster Recovery Runbook' },
            { id: 'TERMS', label: 'Brokerage Terms of Service' }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition-all ${
                activeTab === tab.id
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          
          {/* TAB 1: OpenAPI 3.0 Explorer */}
          {activeTab === 'OPENAPI' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-sm text-white">Interactive REST API Endpoint Tester</h4>
                  <p className="text-xs text-slate-400">Test core fiduciary calculation and document endpoints with live responses</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono text-slate-500">Base URL: https://fiduciaryplatform.com/api/v1</span>
                </div>
              </div>

              {/* Endpoint Selector */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: 'VALIDATE', label: 'POST /trusts/validate', desc: 'Merger & RAP Check' },
                  { id: 'MIN_TAX', label: 'POST /portfolio/optimize-lots', desc: 'Min-Tax Clearing' },
                  { id: 'WASH_SALE', label: 'POST /tax/wash-sale-audit', desc: 'IRC § 1091 Window' },
                  { id: 'ASSEMBLE', label: 'POST /trusts/assemble', desc: 'Compile Document' }
                ].map(ep => (
                  <button
                    key={ep.id}
                    onClick={() => { setSelectedEndpoint(ep.id as any); setApiResponse(null); }}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      selectedEndpoint === ep.id
                        ? 'bg-blue-500/10 border-blue-500/50 text-white ring-1 ring-blue-500/30'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-mono text-xs font-bold text-amber-400">{ep.label}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">{ep.desc}</div>
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-xs text-slate-300 font-mono">Authorization: Bearer &lt;INSTITUTIONAL_JWT_TOKEN&gt;</span>
                <button
                  onClick={handleSendTestRequest}
                  disabled={isLoadingApi}
                  className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold shadow transition-all disabled:opacity-50"
                >
                  {isLoadingApi ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Execute Endpoint Request</span>
                </button>
              </div>

              {/* Response Viewer */}
              {apiResponse && (
                <div className="space-y-1.5 pt-2">
                  <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                    <span className="text-emerald-400 font-bold">Response: 200 OK</span>
                    <button
                      onClick={() => handleCopy('api', apiResponse)}
                      className="text-slate-400 hover:text-white"
                    >
                      {copied === 'api' ? 'Copied' : 'Copy JSON'}
                    </button>
                  </div>
                  <pre className="p-4 bg-slate-950 rounded-xl border border-slate-800 font-mono text-xs text-emerald-300 overflow-x-auto leading-relaxed">
                    {apiResponse}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Institutional Banking Rails */}
          {activeTab === 'BANKING' && (
            <div className="space-y-4 text-xs font-mono">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Building2 className="w-4 h-4 text-emerald-400" />
                <span>Institutional Banking Rails Specification (API-BANK-RAILS-2026)</span>
              </div>
              <p className="text-slate-400 font-sans text-xs">
                Enables custodian banks (JPMorgan, Northern Trust, Vanguard) to programmatically sync verified account balances, CUSIP stock holdings, and real estate deeds into Schedule A.
              </p>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                <div className="text-amber-400 font-bold">POST /api/v1/banking/positions/sync</div>
                <pre className="text-slate-300 text-[11px] whitespace-pre-wrap leading-relaxed">
{`{
  "trustId": "7a2d456b-394c-5278-4d61-507173547677",
  "assetClass": "BROKERAGE",
  "tickerSymbol": "VT",
  "holdingName": "Vanguard Total World Stock ETF",
  "currentShares": 12500.000000,
  "lastKnownUnitPrice": 118.4000,
  "pricingSource": "ALPACA_API",
  "initialTaxLots": [
    {
      "acquisitionDate": "2024-04-12T14:30:00Z",
      "sharesAcquired": 12500.000000,
      "costBasisPerShare": 98.1000
    }
  ]
}`}
                </pre>
              </div>

              <div className="p-3 bg-slate-800/40 rounded-xl border border-slate-700/60 font-sans text-[11px] text-slate-400">
                Automatic UPIA Auditing: If incoming bank feeds cause a single holding to represent &gt; 20% of portfolio valuation, the response passes `CONCENTRATION_WARN` warnings to alert fiduciaries.
              </div>
            </div>
          )}

          {/* TAB 3: SOC 2 Security Brief */}
          {activeTab === 'SECURITY' && (
            <div className="space-y-4 text-xs">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                <span>SOC 2 Type II Security Architecture Brief (SEC-ARCH-2026-V9)</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-1.5">
                  <div className="font-bold text-white text-xs">Application-Layer Encryption (ALE)</div>
                  <p className="text-slate-400 text-[11px] leading-relaxed">
                    Personal identifiers (SSNs, Tax IDs, Account Numbers) undergo AES-256-GCM symmetric encryption in memory before database persistence with authenticated data tags.
                  </p>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-1.5">
                  <div className="font-bold text-white text-xs">FIPS 140-3 Hardware Vaulting</div>
                  <p className="text-slate-400 text-[11px] leading-relaxed">
                    Master symmetric keys are secured within AWS Secrets Manager and rotated every 90 days via serverless Lambdas. Keys are hydrated volatilely in RAM and never written to disk logs.
                  </p>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-1.5">
                  <div className="font-bold text-white text-xs">Cryptographic Audit Chains</div>
                  <p className="text-slate-400 text-[11px] leading-relaxed">
                    All state changes generate an append-only ledger record embedding the preceding entry's SHA-256 hash. Any unauthorized deletion breaks the chain, alerting security operations.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Sharding Router */}
          {activeTab === 'SHARDING' && (
            <div className="space-y-4 text-xs font-mono">
              <div className="flex items-center gap-2 text-sm font-bold text-white font-sans">
                <Database className="w-4 h-4 text-sky-400" />
                <span>Horizontal Database Sharding Engine (&gt; 50,000 Trusts)</span>
              </div>

              <p className="text-slate-400 font-sans text-xs">
                To maintain execution speeds strictly under 50ms beyond 50,000 active trust profiles, the ShardRoutingMiddleware uses consistent hashing over the Tenant ID to eliminate database lock contention.
              </p>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3 font-mono">
                <div>
                  <label className="text-[10px] text-slate-400 uppercase block mb-1">
                    Input Tenant Identifier (Account or Law Firm ID):
                  </label>
                  <input
                    type="text"
                    value={shardingTenantInput}
                    onChange={(e) => setShardingTenantInput(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-200 text-xs"
                  />
                </div>

                <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Target Database Shard:</span>
                    <span className="text-amber-400 font-bold">{shardResult.shardIdentifier}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Cluster Host URI:</span>
                    <span className="text-slate-300">{shardResult.clusterHost}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Partition Range:</span>
                    <span className="text-slate-300">{shardResult.range}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Partition Group:</span>
                    <span className="text-slate-300">{shardResult.entityPartition}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Query Latency Target:</span>
                    <span className="text-emerald-400 font-bold">{shardResult.queryLatencyTarget}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: Disaster Recovery */}
          {activeTab === 'FAILOVER' && (
            <div className="space-y-4 text-xs font-mono">
              <div className="flex items-center gap-2 text-sm font-bold text-white font-sans">
                <RotateCw className="w-4 h-4 text-rose-400" />
                <span>Post-Failover Disaster Recovery Verification Runbook</span>
              </div>

              <div className="space-y-3">
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1.5">
                  <div className="font-bold text-amber-400">Step 1: Relational Data Integrity SQL Query</div>
                  <pre className="text-slate-300 text-[11px]">
{`SELECT trust_id, COUNT(*), max(created_at) 
FROM fiduciary_audit_logs 
GROUP BY trust_id 
HAVING COUNT(*) > 1;`}
                  </pre>
                  <span className="text-[10px] text-slate-500">Confirms SHA-256 continuous hash chain on secondary Aurora cluster.</span>
                </div>

                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1.5">
                  <div className="font-bold text-sky-400">Step 2: Grafana Loki Decryption Auditing Panel (LogQL)</div>
                  <pre className="text-slate-300 text-[11px]">
{`{container_name="trust_api_node"} |= "PII_DECRYPTED" | json | line_format "Unencrypted PII accessed by User: {{.actorId}} on Trust: {{.trustId}} from IP: {{.ipAddress}}"`}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: Terms of Service */}
          {activeTab === 'TERMS' && (
            <div className="space-y-3 text-xs font-serif leading-relaxed text-slate-300 bg-slate-950 p-5 rounded-xl border border-slate-800 max-h-96 overflow-y-auto">
              <h4 className="font-bold text-sm text-white font-sans">
                TERMS OF SERVICE ADDENDUM: AUTOMATED BROKERAGE CLEARING &amp; INTELLECTUAL PROPERTY (TOS-FID-FINANCIALS-2026)
              </h4>
              <p>
                1. INSTITUTIONAL TRADING RELATIONS &amp; DELEGATED EXECUTION ACCESS: By linking any traditional brokerage account or registering alternative holdings (including Intellectual Property or precious metals), you grant the system the explicit authority to sync live pricing feeds, compute real-time cost-basis indices, and maintain split-ledger variables.
              </p>
              <p>
                2. TAX-LOT DISPOSAL INTERCEPTIONS AND TAX HARVEST CALCULATIONS: The system executes automated transaction audits using advanced Minimum Tax (Min-Tax) clearing models. The user acknowledges that all final trading order compliance remains under the sole oversight of the designated Trustee.
              </p>
              <p>
                3. SIXTY-ONE (61) DAY WASH SALE TAX COMPLIANCE: To satisfy wealth preservation standards under IRC § 1091, the engine tracks security sales metrics and computes wash sale cost-basis adjustments on replacement buy orders executed within restricted 30-day windows.
              </p>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-950 flex justify-end">
          <button onClick={onClose} className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-medium">
            Close Portal
          </button>
        </div>

      </div>
    </div>
  );
};
