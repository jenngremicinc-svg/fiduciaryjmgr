import React, { useState } from 'react';
import { 
  Building2, 
  Landmark, 
  CheckCircle2, 
  Clock, 
  FileText, 
  Plus, 
  Trash2, 
  Send, 
  ShieldCheck, 
  Copy, 
  Check, 
  Printer,
  Home,
  Briefcase,
  Layers,
  Lock,
  Unlock
} from 'lucide-react';
import { TrustModel, TrustAssetModel, AssetClass, FundingStatus } from '../types/trust';
import { STATE_STATUTORY_PROFILES } from '../data/statutoryRules';
import { CertificationOfTrustView } from './CertificationOfTrustView';
import { compileInstitutionalTransferLetter } from '../services/documentCompiler';

interface Props {
  trust: TrustModel;
  assets: TrustAssetModel[];
  setAssets: React.Dispatch<React.SetStateAction<TrustAssetModel[]>>;
  onAdvanceToAccounting: () => void;
}

export const FundingModule: React.FC<Props> = ({
  trust,
  assets,
  setAssets,
  onAdvanceToAccounting
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'OVERVIEW' | 'CERTIFICATION' | 'ASSET_SCHEDULE' | 'TRANSFER_LETTERS'>('OVERVIEW');
  const [selectedInstitution, setSelectedInstitution] = useState<string>('JPMorgan Chase Bank, N.A.');
  const [targetAccount, setTargetAccount] = useState<string>('Acct #983-201844-01 (Checking & Savings)');
  const [letterCopied, setLetterCopied] = useState(false);

  const stateProfile = STATE_STATUTORY_PROFILES[trust.governingLawState] || STATE_STATUTORY_PROFILES.UTC_DEFAULT;
  const trustees = trust.entities.filter(e => e.role === 'PRIMARY_TRUSTEE');
  const trusteesList = trustees.map(t => `${t.firstName} ${t.lastName}`).join(' and ');

  const totalAssetValue = assets.reduce((sum, a) => sum + (Number(a.estimatedValue) || 0), 0);
  const transferredValue = assets
    .filter(a => a.status === 'VERIFIED_BY_TRUSTEE' || a.status === 'DOCUMENTATION_SUBMITTED')
    .reduce((sum, a) => sum + (Number(a.estimatedValue) || 0), 0);

  const fundingPercentage = totalAssetValue > 0 ? Math.round((transferredValue / totalAssetValue) * 100) : 0;

  const handleAddAsset = () => {
    const newAsset: TrustAssetModel = {
      id: `asset-${Date.now()}`,
      trustId: trust.id,
      assetName: 'New Financial or Real Property Asset',
      category: 'BANK_ACCOUNT',
      estimatedValue: 50000,
      accountOrParcelNumber: 'Acct/APN #Pending',
      status: 'PENDING_TRANSFER',
      createdAt: new Date().toISOString()
    };
    setAssets(prev => [...prev, newAsset]);
  };

  const handleUpdateAsset = (id: string, field: keyof TrustAssetModel, value: any) => {
    setAssets(prev => prev.map(a => a.id === id ? { ...a, [field]: value } : a));
  };

  const handleDeleteAsset = (id: string) => {
    setAssets(prev => prev.filter(a => a.id !== id));
  };

  // Adapter for compileInstitutionalTransferLetter
  const trustDataCompat: any = {
    trustName: trust.name,
    executionDate: trust.executionDate,
    governingState: trust.governingLawState,
    trustees: trustees.map(t => ({ name: `${t.firstName} ${t.lastName}` }))
  };

  const transferLetter = compileInstitutionalTransferLetter(trustDataCompat, selectedInstitution, targetAccount);

  return (
    <div className="space-y-6 max-w-5xl mx-auto py-6 px-4">
      {/* Sub Tabs Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-400">
              Funding Interface • Relational Table: `trust_assets`
            </span>
            <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded border border-slate-700">
              {assets.length} Assets Tracked
            </span>
          </div>
          <h2 className="text-base font-bold text-white mt-0.5 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-amber-400" />
            Trust Funding, Certification &amp; Titling Engine
          </h2>
          <p className="text-xs text-slate-400">
            A trust is completely useless if it is empty. Execute re-titling across banking, real estate, and brokerage accounts.
          </p>
        </div>

        {/* Funding Status Gauge */}
        <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 flex items-center gap-4 text-xs">
          <div>
            <div className="text-slate-400 text-[11px]">Funding Completion</div>
            <div className="font-bold text-amber-400 text-sm">
              ${transferredValue.toLocaleString()} / ${totalAssetValue.toLocaleString()} ({fundingPercentage}%)
            </div>
          </div>
          <div className="w-24 bg-slate-800 h-2.5 rounded-full overflow-hidden">
            <div 
              className="bg-gradient-to-r from-amber-500 to-emerald-500 h-full rounded-full transition-all duration-500" 
              style={{ width: `${fundingPercentage}%` }}
            />
          </div>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex space-x-2 border-b border-slate-800 pb-2 text-xs">
        <button
          onClick={() => setActiveSubTab('OVERVIEW')}
          className={`px-3.5 py-2 rounded-lg font-medium transition-colors ${
            activeSubTab === 'OVERVIEW'
              ? 'bg-amber-500 text-slate-950 font-bold'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          1. Deed &amp; Funding Guide
        </button>
        <button
          onClick={() => setActiveSubTab('ASSET_SCHEDULE')}
          className={`px-3.5 py-2 rounded-lg font-medium transition-colors ${
            activeSubTab === 'ASSET_SCHEDULE'
              ? 'bg-amber-500 text-slate-950 font-bold'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          2. Asset Inventory (Schedule A)
        </button>
        <button
          onClick={() => setActiveSubTab('CERTIFICATION')}
          className={`px-3.5 py-2 rounded-lg font-medium transition-colors ${
            activeSubTab === 'CERTIFICATION'
              ? 'bg-amber-500 text-slate-950 font-bold'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          3. Bank Certification of Trust (UTC § 1013)
        </button>
        <button
          onClick={() => setActiveSubTab('TRANSFER_LETTERS')}
          className={`px-3.5 py-2 rounded-lg font-medium transition-colors ${
            activeSubTab === 'TRANSFER_LETTERS'
              ? 'bg-amber-500 text-slate-950 font-bold'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          4. Retitling Letter Generator
        </button>

        <button
          onClick={onAdvanceToAccounting}
          className="ml-auto px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition-colors flex items-center gap-1.5 shadow"
        >
          Go to UFIPA Split-Ledger &rarr;
        </button>
      </div>

      {/* SUB-TAB 1: OVERVIEW */}
      {activeSubTab === 'OVERVIEW' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
                <Home className="w-4 h-4" />
                Real Estate Deed Transfers
              </div>
              <p className="text-slate-300">
                Execute and record a <strong>Grant Deed</strong> or <strong>Quitclaim Deed</strong> with the County Assessor-Recorder transferring title from Grantor to Trustee.
              </p>
              <div className="text-[11px] text-slate-400 bg-slate-950 p-2.5 rounded border border-slate-800 space-y-1">
                <div>• Include statutory tax exemption reference.</div>
                <div>• File Preliminary Change of Ownership Report (PCOR).</div>
                <div>• Retain title insurance endorsement (ALTA 107.9).</div>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-blue-400 font-semibold text-sm">
                <Landmark className="w-4 h-4" />
                Bank &amp; Depository Accounts
              </div>
              <p className="text-slate-300">
                Re-title checking, savings, and CDs to the Trust entity using the statutory <strong>Certification of Trust</strong> under {stateProfile.certificationOfTrustRef}.
              </p>
              <div className="text-[11px] text-slate-400 bg-slate-950 p-2.5 rounded border border-slate-800 space-y-1">
                <div>• Do not close accounts if check history matters.</div>
                <div>• Update signature card with acting Trustee.</div>
                <div>• Keep tax ID linked (SSN if revocable / EIN if irrevocable).</div>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-purple-400 font-semibold text-sm">
                <Briefcase className="w-4 h-4" />
                Brokerage &amp; Business Entities
              </div>
              <p className="text-slate-300">
                Transfer investment portfolios and assign LLC or corporate shares directly into the Trustee&apos;s name.
              </p>
              <div className="text-[11px] text-slate-400 bg-slate-950 p-2.5 rounded border border-slate-800 space-y-1">
                <div>• Execute formal LLC Assignment of Membership Interest.</div>
                <div>• Submit Institutional Retitling Letter.</div>
                <div>• Preserve cost basis under UFIPA principal ledger.</div>
              </div>
            </div>
          </div>

          {/* Exact Legal Titling String Box */}
          <div className="bg-amber-950/20 border border-amber-600/40 rounded-xl p-4 text-xs space-y-2">
            <span className="font-semibold text-amber-300 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-amber-400" />
              Statutory Exact Legal Titling Formula
            </span>
            <div className="font-mono text-sm bg-slate-950 text-amber-200 p-3 rounded border border-amber-500/30 selection:bg-amber-400 selection:text-slate-950">
              &quot;{trusteesList}, Trustee of the {trust.name}, dated {new Date(trust.executionDate || Date.now()).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}&quot;
            </div>
            <p className="text-[11px] text-slate-400">
              Provide this exact verbatim phrase to escrow officers, banks, and title companies to prevent recording rejections or title defects.
            </p>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: ASSET SCHEDULE */}
      {activeSubTab === 'ASSET_SCHEDULE' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4 text-xs">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Schedule A — Initial Trust Property Inventory
              </h3>
              <p className="text-slate-400 text-[11px]">
                Assets conveyed to the Trust upon inception; serves as baseline for UFIPA Principal ledger.
              </p>
            </div>
            <button
              onClick={handleAddAsset}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Asset to Schedule A
            </button>
          </div>

          <div className="space-y-3">
            {assets.map((asset) => (
              <div 
                key={asset.id}
                className="bg-slate-950 p-3.5 rounded-lg border border-slate-800 grid grid-cols-1 md:grid-cols-5 gap-3 items-center"
              >
                <div className="md:col-span-2 space-y-1">
                  <div className="flex items-center gap-2">
                    <select
                      value={asset.category}
                      onChange={e => handleUpdateAsset(asset.id, 'category', e.target.value as AssetClass)}
                      className="bg-slate-900 border border-slate-700 rounded px-2 py-0.5 text-[11px] text-amber-300"
                    >
                      <option value="REAL_ESTATE">Real Estate</option>
                      <option value="BROKERAGE">Brokerage / Equities</option>
                      <option value="BANK_ACCOUNT">Bank Depository</option>
                      <option value="DIGITAL_ASSET">Digital Assets / Crypto</option>
                      <option value="PERSONAL_PROPERTY">Personal Property</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={asset.assetName}
                    onChange={e => handleUpdateAsset(asset.id, 'assetName', e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-slate-200 font-medium"
                    placeholder="Asset Description"
                  />
                </div>

                <div>
                  <label className="text-[10px] text-slate-400 block mb-0.5">Account / APN Number</label>
                  <input
                    type="text"
                    value={asset.accountOrParcelNumber}
                    onChange={e => handleUpdateAsset(asset.id, 'accountOrParcelNumber', e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-300 font-mono text-[11px]"
                  />
                </div>

                <div>
                  <label className="text-[10px] text-slate-400 block mb-0.5">Estimated Value ($)</label>
                  <input
                    type="number"
                    value={asset.estimatedValue}
                    onChange={e => handleUpdateAsset(asset.id, 'estimatedValue', parseFloat(e.target.value) || 0)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200 font-mono font-semibold"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="grow">
                    <label className="text-[10px] text-slate-400 block mb-0.5">Funding Status</label>
                    <select
                      value={asset.status}
                      onChange={e => handleUpdateAsset(asset.id, 'status', e.target.value as FundingStatus)}
                      className={`w-full border rounded px-2 py-1 text-[11px] font-medium ${
                        asset.status === 'VERIFIED_BY_TRUSTEE'
                          ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                          : 'bg-amber-950/60 border-amber-700 text-amber-300'
                      }`}
                    >
                      <option value="PENDING_TRANSFER">Pending Transfer</option>
                      <option value="DOCUMENTATION_SUBMITTED">Documentation Submitted</option>
                      <option value="VERIFIED_BY_TRUSTEE">Verified by Trustee</option>
                      <option value="REJECTED">Rejected by Institution</option>
                    </select>
                  </div>

                  <button
                    onClick={() => handleDeleteAsset(asset.id)}
                    className="p-1.5 text-rose-400 hover:text-rose-300 self-end mb-1"
                    title="Delete Asset"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: BANK CERTIFICATION OF TRUST (UTC § 1013) */}
      {activeSubTab === 'CERTIFICATION' && (
        <CertificationOfTrustView trust={trustDataCompat} />
      )}

      {/* SUB-TAB 4: RETITLING LETTER GENERATOR */}
      {activeSubTab === 'TRANSFER_LETTERS' && (
        <div className="space-y-4 text-xs">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-semibold text-white">
              Institutional Account Re-titling Letter Generator
            </h3>
            <p className="text-slate-400">
              Generates formal written fiduciary transfer instructions for banks, brokerage firms, and transfer agents.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-300 mb-1 font-medium">Financial Institution / Custodian</label>
                <input
                  type="text"
                  value={selectedInstitution}
                  onChange={e => setSelectedInstitution(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200"
                  placeholder="e.g. Charles Schwab &amp; Co."
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1 font-medium">Account Details / Identifiers</label>
                <input
                  type="text"
                  value={targetAccount}
                  onChange={e => setTargetAccount(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200"
                  placeholder="e.g. Brokerage Acct #4928-1029"
                />
              </div>
            </div>
          </div>

          <div className="bg-white text-slate-900 p-8 rounded-xl shadow-lg border border-slate-300 font-mono text-xs leading-relaxed space-y-4">
            <div className="flex items-center justify-between border-b pb-3 font-sans">
              <span className="font-bold text-slate-700 uppercase tracking-wider text-xs">
                Official Fiduciary Instruction Letter
              </span>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(transferLetter);
                  setLetterCopied(true);
                  setTimeout(() => setLetterCopied(false), 2000);
                }}
                className="px-3 py-1 rounded bg-slate-800 text-white hover:bg-slate-700 flex items-center gap-1 text-xs"
              >
                {letterCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {letterCopied ? 'Copied' : 'Copy Letter'}
              </button>
            </div>
            <pre className="whitespace-pre-wrap">{transferLetter}</pre>
          </div>
        </div>
      )}
    </div>
  );
};
