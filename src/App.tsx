import { useState, useMemo } from 'react';
import { INITIAL_TRUST_DATA, INITIAL_TRUST_ASSETS } from './data/initialData';
import { INITIAL_PORTFOLIO_HOLDINGS } from './data/initialHoldingsData';
import { DEFAULT_LEDGER_TRANSACTIONS } from './services/accountingEngine';
import { TrustValidationEngine } from './services/trustValidationEngine';
import { 
  TrustModel, 
  TrustAssetModel, 
  LedgerTransaction, 
  TenantMode, 
  PortfolioHoldingModel,
  TrustType
} from './types/trust';
import { Navigation, ActiveTab } from './components/Navigation';
import { PillarPillHeader } from './components/PillarPillHeader';
import { TenantModeToggle } from './components/TenantModeToggle';
import { IntakeInterview } from './components/IntakeInterview';
import { RulesEngineAudit } from './components/RulesEngineAudit';
import { DocumentCompilerView } from './components/DocumentCompilerView';
import { FundingModule } from './components/FundingModule';
import { AccountingLedger } from './components/AccountingLedger';
import { PortfolioHoldingsManager } from './components/PortfolioHoldingsManager';
import { RelationalSchemaViewer } from './components/RelationalSchemaViewer';
import { AuditLogViewer } from './components/AuditLogViewer';
import { LegalHoldManager } from './components/LegalHoldManager';
import { AccountingPeriodManager } from './components/AccountingPeriodManager';
import { ComponentManifestView } from './components/ComponentManifestView';

// Enterprise Modals
import { TestRunnerModal } from './components/TestRunnerModal';
import { PlaidLinkModal } from './components/PlaidLinkModal';
import { IdentityVelocityModal } from './components/IdentityVelocityModal';
import { SpecialtyProvisionsModal } from './components/SpecialtyProvisionsModal';
import { StripeBillingModal } from './components/StripeBillingModal';
import { TelemetryMetricsModal } from './components/TelemetryMetricsModal';
import { KeyRotationModal } from './components/KeyRotationModal';
import { DeveloperApiModal } from './components/DeveloperApiModal';

// Icons for launcher bar
import { 
  Terminal, 
  CreditCard, 
  Activity, 
  Key, 
  BookOpen, 
  ShieldAlert, 
  FileCode, 
  Building2 
} from 'lucide-react';

export default function App() {
  const [trust, setTrust] = useState<TrustModel>(INITIAL_TRUST_DATA);
  const [assets, setAssets] = useState<TrustAssetModel[]>(INITIAL_TRUST_ASSETS);
  const [holdings, setHoldings] = useState<PortfolioHoldingModel[]>(INITIAL_PORTFOLIO_HOLDINGS);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>(DEFAULT_LEDGER_TRANSACTIONS);
  const [activeTab, setActiveTab] = useState<ActiveTab>('INTAKE');
  const [activePillarFilter, setActivePillarFilter] = useState<'ALL' | 'LEGAL' | 'ACCOUNTING' | 'WORKFLOW'>('ALL');
  const [tenantMode, setTenantMode] = useState<TenantMode>('B2C_CONSUMER');

  // Enterprise Modals State
  const [showTestRunner, setShowTestRunner] = useState(false);
  const [showPlaid, setShowPlaid] = useState(false);
  const [showVelocity, setShowVelocity] = useState(false);
  const [showSpecialty, setShowSpecialty] = useState(false);
  const [showBilling, setShowBilling] = useState(false);
  const [showTelemetry, setShowTelemetry] = useState(false);
  const [showKeyRotation, setShowKeyRotation] = useState(false);
  const [showApiDocs, setShowApiDocs] = useState(false);

  // Sync tenant mode with trust model
  const handleTenantModeChange = (mode: TenantMode) => {
    setTenantMode(mode);
    setTrust(prev => ({
      ...prev,
      isProfessionalDraft: mode === 'B2B_PROFESSIONAL'
    }));
  };

  // Real-time Fiduciary Validation Engine
  const validationResult = useMemo(() => {
    return TrustValidationEngine.validate(trust);
  }, [trust]);

  const validationErrors = validationResult.errors;
  const fatalCount = validationErrors.filter(e => e.severity === 'FATAL').length;
  const warningCount = validationErrors.filter(e => e.severity === 'WARNING').length;

  const handleExecutionCompleted = (dateStr: string) => {
    setTrust(prev => ({
      ...prev,
      isExecuted: true,
      executionDate: dateStr
    }));
  };

  const handleApplyScenario = (scenarioType: 'COMPLIANT_DYNASTY' | 'DOCTRINE_OF_MERGER' | 'HEMS_TAX_TRAP' | 'NY_STRICT_RAP' | 'FLORIDA_DYNASTY') => {
    if (scenarioType === 'COMPLIANT_DYNASTY') {
      setTrust({
        ...INITIAL_TRUST_DATA,
        name: 'The Sterling Family Dynasty Trust',
        governingLawState: 'CA',
        type: 'IRREVOCABLE_ASSET_PROTECTION',
        isProfessionalDraft: tenantMode === 'B2B_PROFESSIONAL',
        distributionRule: {
          standard: 'HEMS',
          principalSplitRule: 'UPIA_DEFAULT'
        },
        hasRAPTerminationClause: true
      });
      setActiveTab('INTAKE');
    } else if (scenarioType === 'DOCTRINE_OF_MERGER') {
      setTrust({
        ...INITIAL_TRUST_DATA,
        name: 'The Dissolving Merger Test Trust',
        governingLawState: 'CA',
        type: 'REVOCABLE_LIVING',
        entities: [
          {
            id: 'ent-alexander-cross',
            firstName: 'Alexander',
            lastName: 'Cross',
            role: 'SETTLOR',
            priority: 1,
            isCorporateEntity: false,
            streetAddress: '100 Ocean View, Malibu, CA'
          },
          {
            id: 'ent-alexander-cross',
            firstName: 'Alexander',
            lastName: 'Cross',
            role: 'PRIMARY_TRUSTEE',
            priority: 1,
            isCorporateEntity: false,
            streetAddress: '100 Ocean View, Malibu, CA'
          },
          {
            id: 'ent-alexander-cross',
            firstName: 'Alexander',
            lastName: 'Cross',
            role: 'BENEFICIARY',
            priority: 1,
            isCorporateEntity: false,
            streetAddress: '100 Ocean View, Malibu, CA'
          }
        ],
        hasRAPTerminationClause: false
      });
      setActiveTab('RULES_ENGINE');
    } else if (scenarioType === 'HEMS_TAX_TRAP') {
      setTrust({
        ...INITIAL_TRUST_DATA,
        name: 'The Tax Trap Exposure Trust',
        governingLawState: 'TX',
        type: 'IRREVOCABLE_ASSET_PROTECTION',
        isProfessionalDraft: false,
        distributionRule: {
          standard: 'ABSOLUTE_DISCRETION',
          principalSplitRule: 'UPIA_DEFAULT'
        }
      });
      setActiveTab('RULES_ENGINE');
    } else if (scenarioType === 'NY_STRICT_RAP') {
      setTrust({
        ...INITIAL_TRUST_DATA,
        name: 'The Empire State Fiduciary Trust',
        governingLawState: 'NY',
        type: 'IRREVOCABLE_ASSET_PROTECTION',
        hasRAPTerminationClause: true
      });
      setActiveTab('RULES_ENGINE');
    } else if (scenarioType === 'FLORIDA_DYNASTY') {
      setTrust({
        ...INITIAL_TRUST_DATA,
        name: 'The Palm Beach 1,000-Year Dynasty Trust',
        governingLawState: 'FL',
        type: 'IRREVOCABLE_ASSET_PROTECTION',
        hasRAPTerminationClause: true
      });
      setActiveTab('RULES_ENGINE');
    }
  };

  const handleApplySpecialtyTemplate = (trustType: TrustType, customClause?: string) => {
    setTrust(prev => ({
      ...prev,
      type: trustType,
      distributionRule: {
        ...prev.distributionRule,
        customClause: customClause || prev.distributionRule.customClause
      }
    }));
    setActiveTab('RULES_ENGINE');
  };

  const handlePlaidAssetsSynced = (newAssets: TrustAssetModel[]) => {
    setAssets(prev => [...newAssets, ...prev]);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans antialiased selection:bg-amber-400 selection:text-slate-950">
      
      {/* Visual Architectural Pillar Header */}
      <PillarPillHeader
        errors={validationErrors}
        activePillarFilter={activePillarFilter}
        onSelectPillarFilter={(pillar) => {
          setActivePillarFilter(pillar);
          if (activeTab !== 'RULES_ENGINE') {
            setActiveTab('RULES_ENGINE');
          }
        }}
      />

      {/* Main Workflow Stepper Navigation */}
      <Navigation
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        fatalCount={fatalCount}
        warningCount={warningCount}
        tenantMode={tenantMode}
        isExecuted={trust.isExecuted}
        onOpenTestRunner={() => setShowTestRunner(true)}
        onOpenPlaid={() => setShowPlaid(true)}
        onOpenVelocity={() => setShowVelocity(true)}
        onOpenSpecialty={() => setShowSpecialty(true)}
        onOpenBilling={() => setShowBilling(true)}
        onOpenTelemetry={() => setShowTelemetry(true)}
        onOpenKeyRotation={() => setShowKeyRotation(true)}
        onOpenApiDocs={() => setShowApiDocs(true)}
      />

      {/* Subheader & Enterprise Quick-Tool Launcher Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-3 w-full space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <TenantModeToggle
            tenantMode={tenantMode}
            setTenantMode={handleTenantModeChange}
          />

          {/* Quick Action Launcher Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            <button
              onClick={() => setShowTestRunner(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20 transition-all font-mono text-[11px] whitespace-nowrap"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Jest Test Suite</span>
            </button>

            <button
              onClick={() => setShowPlaid(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-300 hover:bg-blue-500/20 transition-all font-mono text-[11px] whitespace-nowrap"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Plaid Link</span>
            </button>

            <button
              onClick={() => setShowSpecialty(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 transition-all font-mono text-[11px] whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Specialty Library</span>
            </button>

            <button
              onClick={() => setShowVelocity(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 hover:bg-rose-500/20 transition-all font-mono text-[11px] whitespace-nowrap"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Fraud Velocity</span>
            </button>

            <button
              onClick={() => setShowTelemetry(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-500/10 border border-violet-500/30 text-violet-300 hover:bg-violet-500/20 transition-all font-mono text-[11px] whitespace-nowrap"
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Prometheus 50ms</span>
            </button>

            <button
              onClick={() => setShowBilling(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#635bff]/20 border border-[#635bff]/40 text-[#a59fff] hover:bg-[#635bff]/30 transition-all font-mono text-[11px] whitespace-nowrap"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Stripe Billing</span>
            </button>

            <button
              onClick={() => setShowKeyRotation(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-700 transition-all font-mono text-[11px] whitespace-nowrap"
            >
              <Key className="w-3.5 h-3.5" />
              <span>AWS Vault</span>
            </button>

            <button
              onClick={() => setShowApiDocs(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-700 transition-all font-mono text-[11px] whitespace-nowrap"
            >
              <FileCode className="w-3.5 h-3.5" />
              <span>API &amp; Docs</span>
            </button>
          </div>
        </div>
      </div>

      {/* Dynamic Tab Views */}
      <main className="grow pb-16">
        {activeTab === 'INTAKE' && (
          <IntakeInterview
            trust={trust}
            setTrust={setTrust}
            onAdvanceToRules={() => setActiveTab('RULES_ENGINE')}
            onApplyScenario={handleApplyScenario}
          />
        )}

        {activeTab === 'RULES_ENGINE' && (
          <RulesEngineAudit
            trust={trust}
            setTrust={setTrust}
            errors={validationErrors}
            activePillarFilter={activePillarFilter}
            setActivePillarFilter={setActivePillarFilter}
            onProceedToDocument={() => setActiveTab('DOCUMENT_COMPILER')}
          />
        )}

        {activeTab === 'DOCUMENT_COMPILER' && (
          <DocumentCompilerView
            trust={trust}
            onExecutionCompleted={handleExecutionCompleted}
            onAdvanceToFunding={() => setActiveTab('FUNDING_MODULE')}
          />
        )}

        {activeTab === 'FUNDING_MODULE' && (
          <FundingModule
            trust={trust}
            assets={assets}
            setAssets={setAssets}
            onAdvanceToAccounting={() => setActiveTab('ACCOUNTING_LEDGER')}
          />
        )}

        {activeTab === 'ACCOUNTING_LEDGER' && (
          <AccountingLedger
            trust={trust}
            transactions={transactions}
            setTransactions={setTransactions}
          />
        )}

        {activeTab === 'PORTFOLIO_HOLDINGS' && (
          <PortfolioHoldingsManager
            trust={trust}
            holdings={holdings}
            setHoldings={setHoldings}
          />
        )}

        {activeTab === 'SCHEMA_VIEWER' && (
          <RelationalSchemaViewer
            trust={trust}
            assets={assets}
          />
        )}

        {activeTab === 'AUDIT_LOGS' && (
          <AuditLogViewer
            trustId={trust.id}
          />
        )}

        {activeTab === 'LEGAL_HOLDS' && (
          <LegalHoldManager
            trustId={trust.id}
          />
        )}

        {activeTab === 'ACCOUNTING_PERIODS' && (
          <AccountingPeriodManager />
        )}

        {activeTab === 'COMPONENT_MANIFEST' && (
          <ComponentManifestView />
        )}
      </main>

      {/* Enterprise Tool Modals */}
      <TestRunnerModal
        isOpen={showTestRunner}
        onClose={() => setShowTestRunner(false)}
        onLoadTestCase={(loadedTrust) => {
          setTrust(loadedTrust);
          setActiveTab('RULES_ENGINE');
        }}
      />

      <PlaidLinkModal
        isOpen={showPlaid}
        onClose={() => setShowPlaid(false)}
        trustId={trust.id}
        onAssetsSynced={handlePlaidAssetsSynced}
      />

      <IdentityVelocityModal
        isOpen={showVelocity}
        onClose={() => setShowVelocity(false)}
        trustId={trust.id}
      />

      <SpecialtyProvisionsModal
        isOpen={showSpecialty}
        onClose={() => setShowSpecialty(false)}
        trust={trust}
        onApplyTemplate={handleApplySpecialtyTemplate}
      />

      <StripeBillingModal
        isOpen={showBilling}
        onClose={() => setShowBilling(false)}
        trust={trust}
        onUnlockCompleted={() => {
          setTrust(prev => ({ ...prev, isExecuted: true }));
        }}
      />

      <TelemetryMetricsModal
        isOpen={showTelemetry}
        onClose={() => setShowTelemetry(false)}
      />

      <KeyRotationModal
        isOpen={showKeyRotation}
        onClose={() => setShowKeyRotation(false)}
        trustId={trust.id}
      />

      <DeveloperApiModal
        isOpen={showApiDocs}
        onClose={() => setShowApiDocs(false)}
      />

      {/* Footer */}
      <footer className="bg-slate-950 border-t border-slate-900 py-4 px-4 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-serif font-bold text-slate-300">The Fiduciary Core Engine</span>
            <span>•</span>
            <span>B2C &amp; B2B Multi-Tenant</span>
            <span>•</span>
            <span>PostgreSQL Relational Schema</span>
            <span>•</span>
            <span>HMAC Webhooks &amp; SHA-256 Audit Chain</span>
          </div>
          <div className="font-mono text-[11px] text-slate-400">
            Governing Law: State of {trust.governingLawState} | RAP Verified | UFIPA Ledger Active
          </div>
        </div>
      </footer>
    </div>
  );
}
