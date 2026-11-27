import React, { useState } from 'react';
import { 
  Building2, 
  Lock, 
  CheckCircle2, 
  ArrowRight, 
  X, 
  ShieldCheck, 
  RotateCw, 
  CreditCard, 
  DollarSign,
  AlertCircle
} from 'lucide-react';
import { TrustAssetModel } from '../types/trust';
import { FiduciaryAuditLogger } from '../services/fiduciaryAuditLogger';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  trustId: string;
  onAssetsSynced: (newAssets: TrustAssetModel[]) => void;
}

interface MockInstitution {
  id: string;
  name: string;
  brandColor: string;
  logoText: string;
  description: string;
  accounts: {
    id: string;
    name: string;
    type: 'BANK_ACCOUNT' | 'PUBLIC_EQUITY' | 'REAL_ESTATE';
    accountNumberMask: string;
    balance: number;
    subLedgerDefault: 'PRINCIPAL' | 'INCOME';
  }[];
}

const MOCK_INSTITUTIONS: MockInstitution[] = [
  {
    id: 'chase',
    name: 'JPMorgan Chase Private Bank',
    brandColor: 'from-blue-700 to-blue-900',
    logoText: 'JPM',
    description: 'Fiduciary Checking, Treasury Sweeps & Custodial Liquidity',
    accounts: [
      {
        id: 'plaid-chase-chk-1',
        name: 'Private Client Trust Demand Deposit',
        type: 'BANK_ACCOUNT',
        accountNumberMask: '...9421',
        balance: 450000,
        subLedgerDefault: 'INCOME'
      },
      {
        id: 'plaid-chase-treas-2',
        name: 'Short-Term Fiduciary Treasury Sweep',
        type: 'BANK_ACCOUNT',
        accountNumberMask: '...1094',
        balance: 850000,
        subLedgerDefault: 'PRINCIPAL'
      }
    ]
  },
  {
    id: 'vanguard',
    name: 'The Vanguard Group Custody',
    brandColor: 'from-red-800 to-red-950',
    logoText: 'VGD',
    description: 'Vanguard Total Stock Market Index & High Yield Muni Portfolio',
    accounts: [
      {
        id: 'plaid-vgd-index-1',
        name: 'Vanguard Institutional 500 Index Trust Shares',
        type: 'PUBLIC_EQUITY',
        accountNumberMask: '...4810',
        balance: 1650000,
        subLedgerDefault: 'PRINCIPAL'
      },
      {
        id: 'plaid-vgd-muni-2',
        name: 'National Ultra-Long Municipal Bond Portfolio',
        type: 'PUBLIC_EQUITY',
        accountNumberMask: '...3321',
        balance: 920000,
        subLedgerDefault: 'PRINCIPAL'
      }
    ]
  },
  {
    id: 'schwab',
    name: 'Charles Schwab Trust Services',
    brandColor: 'from-sky-600 to-sky-800',
    logoText: 'SCH',
    description: 'Institutional Brokerage, Fixed Income & Cash Sweep',
    accounts: [
      {
        id: 'plaid-sch-corp-1',
        name: 'Schwab Corporate Dividend Growth Basket',
        type: 'PUBLIC_EQUITY',
        accountNumberMask: '...7742',
        balance: 780000,
        subLedgerDefault: 'PRINCIPAL'
      }
    ]
  },
  {
    id: 'northern_trust',
    name: 'Northern Trust Wealth Management',
    brandColor: 'from-emerald-800 to-emerald-950',
    logoText: 'NT',
    description: 'Multi-Generation Dynasty Custody & Escrow Liquidity',
    accounts: [
      {
        id: 'plaid-nt-dynasty-1',
        name: 'Northern Trust Fiduciary Preservation Reserve',
        type: 'BANK_ACCOUNT',
        accountNumberMask: '...0028',
        balance: 2200000,
        subLedgerDefault: 'PRINCIPAL'
      }
    ]
  }
];

export const PlaidLinkModal: React.FC<Props> = ({
  isOpen,
  onClose,
  trustId,
  onAssetsSynced
}) => {
  const [step, setStep] = useState<'SELECT_INSTITUTION' | 'AUTHENTICATE' | 'SELECT_ACCOUNTS' | 'EXCHANGE_TOKEN' | 'SUCCESS'>('SELECT_INSTITUTION');
  const [selectedInst, setSelectedInst] = useState<MockInstitution>(MOCK_INSTITUTIONS[0]);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([MOCK_INSTITUTIONS[0].accounts[0].id]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [publicToken, setPublicToken] = useState('public-sandbox-' + Math.random().toString(36).substring(2, 10));
  const [accessToken, setAccessToken] = useState('');

  if (!isOpen) return null;

  const handleSelectInstitution = (inst: MockInstitution) => {
    setSelectedInst(inst);
    setSelectedAccountIds(inst.accounts.map(a => a.id));
    setStep('AUTHENTICATE');
  };

  const handleAuthenticate = () => {
    setIsProcessing(true);
    setTimeout(() => {
      setIsProcessing(false);
      setStep('SELECT_ACCOUNTS');
    }, 700);
  };

  const toggleAccount = (accId: string) => {
    setSelectedAccountIds(prev => 
      prev.includes(accId) ? prev.filter(id => id !== accId) : [...prev, accId]
    );
  };

  const handleExchangeToken = async () => {
    setIsProcessing(true);
    setStep('EXCHANGE_TOKEN');

    const generatedAccessToken = 'access-sandbox-' + Math.random().toString(36).substring(2, 12);
    setAccessToken(generatedAccessToken);

    // Prepare new TrustAssetModel entries
    const chosenAccounts = selectedInst.accounts.filter(a => selectedAccountIds.includes(a.id));
    const newAssetModels: TrustAssetModel[] = chosenAccounts.map(a => ({
      id: `asset-plaid-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      trustId,
      assetName: `${selectedInst.name}: ${a.name} (${a.accountNumberMask})`,
      category: a.type === 'BANK_ACCOUNT' ? 'BANK_ACCOUNT' : a.type === 'REAL_ESTATE' ? 'REAL_ESTATE' : 'BROKERAGE',
      estimatedValue: a.balance,
      accountOrParcelNumber: `Plaid Mask: ${a.accountNumberMask}`,
      status: 'VERIFIED_BY_TRUSTEE',
      createdAt: new Date().toISOString(),
      name: `${selectedInst.name}: ${a.name} (${a.accountNumberMask})`,
      type: a.type,
      valuation: a.balance,
      isFunded: true,
      titlingStatus: 'TITLED_IN_TRUST',
      institutionName: selectedInst.name,
      accountNumberMask: a.accountNumberMask
    }));

    // Log to Fiduciary Audit Log
    await FiduciaryAuditLogger.logEvent({
      trustId,
      action: 'ASSET_VERIFIED',
      performedBy: 'Fiduciary Trustee via Plaid Link API',
      pillar: 'ACCOUNTING',
      details: `Connected ${selectedInst.name} via Plaid OAuth. Ingested ${newAssetModels.length} verified accounts totaling $${chosenAccounts.reduce((sum, acc) => sum + acc.balance, 0).toLocaleString()}. Access Token Ref: ${generatedAccessToken.substring(0, 14)}...`,
      ipAddress: '10.0.4.12'
    });

    setTimeout(() => {
      setIsProcessing(false);
      setStep('SUCCESS');
      onAssetsSynced(newAssetModels);
    }, 900);
  };

  const handleReset = () => {
    setStep('SELECT_INSTITUTION');
    setSelectedInst(MOCK_INSTITUTIONS[0]);
    setIsProcessing(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden text-slate-100 flex flex-col">
        
        {/* Plaid Stylized Header */}
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-black border border-slate-700 flex items-center justify-center font-bold text-white text-xs tracking-wider">
              PLAID
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-white">Plaid Fiduciary Asset Link</h3>
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  SANDBOX
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Direct OAuth 2.0 institutional balance &amp; ownership sync
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Dynamic Body Steps */}
        <div className="p-6 space-y-4">
          
          {step === 'SELECT_INSTITUTION' && (
            <div className="space-y-3">
              <div className="text-xs text-slate-300 font-medium">
                Select your trust custodian or financial banking partner:
              </div>

              <div className="space-y-2">
                {MOCK_INSTITUTIONS.map((inst) => (
                  <button
                    key={inst.id}
                    onClick={() => handleSelectInstitution(inst)}
                    className="w-full text-left p-3 rounded-xl border border-slate-800 bg-slate-950/60 hover:bg-slate-850 hover:border-slate-700 transition-all flex items-center justify-between group"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-lg bg-gradient-to-br ${inst.brandColor} flex items-center justify-center text-white font-bold text-xs tracking-wider shadow`}>
                        {inst.logoText}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white group-hover:text-amber-400 transition-colors">
                          {inst.name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {inst.description}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-amber-400 transition-colors" />
                  </button>
                ))}
              </div>

              <div className="pt-2 flex items-center gap-2 text-[11px] text-slate-400">
                <Lock className="w-3.5 h-3.5 text-slate-500" />
                <span>256-bit encrypted bank connection via Plaid API protocol</span>
              </div>
            </div>
          )}

          {step === 'AUTHENTICATE' && (
            <div className="space-y-4 text-center py-4">
              <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${selectedInst.brandColor} flex items-center justify-center text-white font-black text-lg mx-auto shadow-lg`}>
                {selectedInst.logoText}
              </div>
              <div>
                <h4 className="text-base font-bold text-white">Sign In to {selectedInst.name}</h4>
                <p className="text-xs text-slate-400 mt-1">
                  Authenticate your fiduciary custody credentials to link Schedule A assets
                </p>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 text-left space-y-3 font-mono text-xs">
                <div>
                  <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1">
                    Fiduciary Custodial User ID
                  </label>
                  <input
                    type="text"
                    readOnly
                    value="user_trustee_fiduciary_auth"
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-slate-200"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1">
                    Password / MFA Token
                  </label>
                  <input
                    type="password"
                    readOnly
                    value="••••••••••••••••"
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-slate-200"
                  />
                </div>
              </div>

              <button
                onClick={handleAuthenticate}
                disabled={isProcessing}
                className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition-all shadow-md flex items-center justify-center gap-2"
              >
                {isProcessing ? (
                  <>
                    <RotateCw className="w-4 h-4 animate-spin" />
                    <span>Verifying Fiduciary Credentials...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Authorize Fiduciary Link</span>
                  </>
                )}
              </button>
            </div>
          )}

          {step === 'SELECT_ACCOUNTS' && (
            <div className="space-y-4">
              <div>
                <h4 className="text-sm font-bold text-white">Select Accounts to Retitle into Trust</h4>
                <p className="text-xs text-slate-400">
                  Choose accounts to import into Schedule A and sync with the UFIPA split-ledger:
                </p>
              </div>

              <div className="space-y-2">
                {selectedInst.accounts.map(acc => {
                  const isChecked = selectedAccountIds.includes(acc.id);
                  return (
                    <div
                      key={acc.id}
                      onClick={() => toggleAccount(acc.id)}
                      className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                        isChecked 
                          ? 'bg-amber-500/10 border-amber-500/50 text-white' 
                          : 'bg-slate-950/60 border-slate-800 text-slate-400'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-5 h-5 rounded border flex items-center justify-center ${
                          isChecked ? 'bg-amber-500 border-amber-500 text-slate-950' : 'border-slate-700'
                        }`}>
                          {isChecked && <CheckCircle2 className="w-3.5 h-3.5" />}
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-slate-200">{acc.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            Mask: {acc.accountNumberMask} • Default Ledger: {acc.subLedgerDefault}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono font-bold text-xs text-emerald-400">
                        ${acc.balance.toLocaleString()}
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                onClick={handleExchangeToken}
                disabled={selectedAccountIds.length === 0}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-40"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Exchange Token &amp; Ingest {selectedAccountIds.length} Verified Asset(s)</span>
              </button>
            </div>
          )}

          {step === 'EXCHANGE_TOKEN' && (
            <div className="text-center py-8 space-y-3">
              <RotateCw className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
              <h4 className="font-bold text-sm text-white">Exchanging Public Token with Plaid Core</h4>
              <p className="text-xs text-slate-400 font-mono">
                /item/public_token/exchange &rarr; access-sandbox-tokens...
              </p>
            </div>
          )}

          {step === 'SUCCESS' && (
            <div className="space-y-4 text-center py-2">
              <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-bold text-white">Assets Successfully Synced &amp; Retitled</h4>
                <p className="text-xs text-slate-400 mt-1">
                  Accounts have been appended to Schedule A and recorded in the immutable SHA-256 audit ledger.
                </p>
              </div>

              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-left font-mono text-[11px] space-y-1.5 text-slate-300">
                <div className="flex justify-between">
                  <span className="text-slate-500">Institution:</span>
                  <span>{selectedInst.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Plaid Access Token:</span>
                  <span className="text-amber-400">{accessToken.substring(0, 16)}...</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Audit Status:</span>
                  <span className="text-emerald-400 font-semibold">PLAID_INSTITUTION_SYNCED</span>
                </div>
              </div>

              <button
                onClick={handleReset}
                className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-xs transition-colors"
              >
                Return to Trust Studio
              </button>
            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
          <span>Plaid Link v2 Fiduciary Protocol</span>
          <span>SOC 2 Type II Certified</span>
        </div>

      </div>
    </div>
  );
};
