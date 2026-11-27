import React from 'react';
import { 
  Plus, 
  Trash2, 
  HelpCircle, 
  ShieldAlert, 
  CheckCircle2, 
  Sparkles,
  UserCheck,
  Building,
  Lock,
  Unlock,
  ShieldCheck
} from 'lucide-react';
import { TrustModel, StateJurisdiction, DistributionStandard, TrustType, EntityRole, TrustEntityModel } from '../types/trust';
import { STATE_STATUTORY_PROFILES } from '../data/statutoryRules';

interface Props {
  trust: TrustModel;
  setTrust: React.Dispatch<React.SetStateAction<TrustModel>>;
  onAdvanceToRules: () => void;
  onApplyScenario: (scenarioType: 'COMPLIANT_DYNASTY' | 'DOCTRINE_OF_MERGER' | 'HEMS_TAX_TRAP' | 'NY_STRICT_RAP' | 'FLORIDA_DYNASTY') => void;
}

export const IntakeInterview: React.FC<Props> = ({
  trust,
  setTrust,
  onAdvanceToRules,
  onApplyScenario
}) => {
  const isB2B = trust.isProfessionalDraft;
  const currentStateProfile = STATE_STATUTORY_PROFILES[trust.governingLawState] || STATE_STATUTORY_PROFILES.UTC_DEFAULT;

  const handleStateChange = (state: StateJurisdiction) => {
    setTrust(prev => ({
      ...prev,
      governingLawState: state
    }));
  };

  const handleTypeChange = (type: TrustType) => {
    setTrust(prev => ({
      ...prev,
      type
    }));
  };

  const updateEntity = (id: string, field: keyof TrustEntityModel, value: any) => {
    setTrust(prev => ({
      ...prev,
      entities: prev.entities.map(e => e.id === id ? { ...e, [field]: value } : e)
    }));
  };

  const addEntity = (role: EntityRole, defaultFirstName: string, defaultLastName: string) => {
    const newEntity: TrustEntityModel = {
      id: `ent-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      firstName: defaultFirstName,
      lastName: defaultLastName,
      role: role,
      priority: role === 'SUCCESSOR_TRUSTEE' ? (trust.entities.filter(e => e.role === 'SUCCESSOR_TRUSTEE').length + 1) : 1,
      isCorporateEntity: false,
      streetAddress: '',
      city: '',
      state: trust.governingLawState,
      zip: ''
    };

    setTrust(prev => ({
      ...prev,
      entities: [...prev.entities, newEntity]
    }));
  };

  const removeEntity = (id: string) => {
    setTrust(prev => ({
      ...prev,
      entities: prev.entities.filter(e => e.id !== id)
    }));
  };

  const settlors = trust.entities.filter(e => e.role === 'SETTLOR');
  const trustees = trust.entities.filter(e => e.role === 'PRIMARY_TRUSTEE');
  const successors = trust.entities.filter(e => e.role === 'SUCCESSOR_TRUSTEE').sort((a, b) => a.priority - b.priority);
  const beneficiaries = trust.entities.filter(e => e.role === 'BENEFICIARY');
  const remaindermen = trust.entities.filter(e => e.role === 'REMAINDERMAN');

  return (
    <div className="space-y-6 max-w-5xl mx-auto py-6 px-4">
      {/* Quick Test Scenarios Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
              Quick Test Engine: Verify Fiduciary Guardrails &amp; Statutory Logic
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">
            Click to simulate statutory scenarios
          </span>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            onClick={() => onApplyScenario('COMPLIANT_DYNASTY')}
            className="px-3 py-1.5 rounded-lg bg-emerald-950/60 border border-emerald-700/60 text-emerald-300 hover:bg-emerald-900/80 transition-colors flex items-center gap-1.5 font-medium"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            Compliant California Dynasty Trust
          </button>
          <button
            type="button"
            onClick={() => onApplyScenario('DOCTRINE_OF_MERGER')}
            className="px-3 py-1.5 rounded-lg bg-rose-950/60 border border-rose-700/60 text-rose-300 hover:bg-rose-900/80 transition-colors flex items-center gap-1.5 font-medium"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
            Simulate Fatal &quot;Doctrine of Merger&quot; Defect
          </button>
          <button
            type="button"
            onClick={() => onApplyScenario('HEMS_TAX_TRAP')}
            className="px-3 py-1.5 rounded-lg bg-amber-950/60 border border-amber-700/60 text-amber-300 hover:bg-amber-900/80 transition-colors flex items-center gap-1.5 font-medium"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
            Simulate Tax Trap: Absolute Discretion (IRC § 2041)
          </button>
          <button
            type="button"
            onClick={() => onApplyScenario('NY_STRICT_RAP')}
            className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-750 transition-colors font-medium"
          >
            New York EPTL Strict RAP
          </button>
          <button
            type="button"
            onClick={() => onApplyScenario('FLORIDA_DYNASTY')}
            className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-750 transition-colors font-medium"
          >
            Florida 1,000-Year Dynasty
          </button>
        </div>
      </div>

      {/* Trust Profile & Jurisdiction */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
        <div className="border-b border-slate-800 pb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 text-xs flex items-center justify-center font-bold">1</span>
              Trust Profile &amp; Governing Jurisdiction (Relational Table: `trusts`)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Multi-tenant architecture switches validation behavior based on {isB2B ? 'B2B Professional Firm' : 'B2C Retail Consumer'} mode.
            </p>
          </div>

          <div className="text-right">
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase ${
              isB2B ? 'bg-amber-950 text-amber-300 border border-amber-800' : 'bg-blue-950 text-blue-300 border border-blue-800'
            }`}>
              {isB2B ? 'B2B Override Active' : 'B2C Standard Guardrails'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-300 mb-1">Legal Trust Name</label>
            <input
              type="text"
              value={trust.name}
              onChange={e => setTrust(prev => ({ ...prev, name: e.target.value }))}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-amber-400 font-medium"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">Governing Law State</label>
            <select
              value={trust.governingLawState}
              onChange={e => handleStateChange(e.target.value as StateJurisdiction)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-amber-400"
            >
              <option value="CA">California (Cal. Prob. Code §§ 15000+ / USRAP 90 yr)</option>
              <option value="NY">New York (EPTL / Strict Lives in Being + 21 yr)</option>
              <option value="DE">Delaware (12 Del. C. / Perpetual Dynasty Authorized)</option>
              <option value="FL">Florida (Fla. Stat. Ch. 736 / 1,000 yr RAP)</option>
              <option value="TX">Texas (Tex. Prop. Code Title 9 / 300 yr RAP)</option>
              <option value="NV">Nevada (NRS 163 &amp; 166 / 365 yr Dynasty Asset Shield)</option>
              <option value="WY">Wyoming (Wyo. Stat. § 4-10 / 1,000 yr RAP)</option>
              <option value="IL">Illinois (760 ILCS 3/ / Qualified Perpetual Trust)</option>
              <option value="UTC_DEFAULT">Uniform Trust Code (National Model)</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">Trust Classification</label>
            <select
              value={trust.type}
              onChange={e => handleTypeChange(e.target.value as TrustType)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-amber-400"
            >
              <option value="REVOCABLE_LIVING">Revocable Living Trust (Grantor Tax ID)</option>
              <option value="IRREVOCABLE_ASSET_PROTECTION">Irrevocable Asset Protection Trust (Independent EIN)</option>
              <option value="SPECIAL_NEEDS">Special Needs Trust (Supplemental Care)</option>
              <option value="ILIT">Irrevocable Life Insurance Trust (ILIT)</option>
            </select>
          </div>
        </div>

        {/* State Statutory Snapshot */}
        <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 text-[11px] text-slate-300 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-semibold text-amber-300">{currentStateProfile.name} Baseline:</span>{' '}
            <span className="text-slate-400">{currentStateProfile.probateCodeRef}</span>
          </div>
          <div>
            <span className="font-semibold text-purple-300">Rule Against Perpetuities:</span>{' '}
            <span className="text-slate-400">{currentStateProfile.rapRule.description}</span>
          </div>
          <div>
            <span className="font-semibold text-blue-300">Bank Cert Ref:</span>{' '}
            <span className="text-slate-400">{currentStateProfile.certificationOfTrustRef}</span>
          </div>
        </div>
      </div>

      {/* Relational Entities (Settlor, Trustee, Successors, Beneficiaries) */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-5">
        <div className="border-b border-slate-800 pb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 text-xs flex items-center justify-center font-bold">2</span>
              Trust Entities &amp; Fiduciary Capacity (Relational Table: `trust_entities`)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              The engine validates identity separation to prevent Doctrine of Merger violations.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
          {/* Settlors */}
          <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-amber-400" />
                Settlor / Grantor
              </span>
              <button
                type="button"
                onClick={() => addEntity('SETTLOR', 'Co-Settlor', 'Name')}
                className="text-[11px] text-amber-400 hover:text-amber-300 flex items-center gap-0.5"
              >
                <Plus className="w-3 h-3" /> Add Settlor
              </button>
            </div>
            {settlors.map(s => (
              <div key={s.id} className="p-3 bg-slate-900 rounded-lg border border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Settlor (Grantor)</span>
                  {settlors.length > 1 && (
                    <button type="button" onClick={() => removeEntity(s.id)} className="text-rose-400">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={s.firstName}
                    onChange={e => updateEntity(s.id, 'firstName', e.target.value)}
                    placeholder="First Name"
                    className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-slate-200"
                  />
                  <input
                    type="text"
                    value={s.lastName}
                    onChange={e => updateEntity(s.id, 'lastName', e.target.value)}
                    placeholder="Last Name"
                    className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-slate-200"
                  />
                </div>
                <input
                  type="text"
                  value={s.streetAddress || ''}
                  onChange={e => updateEntity(s.id, 'streetAddress', e.target.value)}
                  placeholder="Street Address, City, State, Zip"
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-slate-200"
                />
              </div>
            ))}
          </div>

          {/* Primary Trustees */}
          <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Building className="w-4 h-4 text-blue-400" />
                Primary Acting Trustee
              </span>
              <button
                type="button"
                onClick={() => addEntity('PRIMARY_TRUSTEE', 'Co-Trustee', 'Name')}
                className="text-[11px] text-amber-400 hover:text-amber-300 flex items-center gap-0.5"
              >
                <Plus className="w-3 h-3" /> Add Co-Trustee
              </button>
            </div>
            {trustees.map(t => (
              <div key={t.id} className="p-3 bg-slate-900 rounded-lg border border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Primary Trustee</span>
                  {isB2B && (
                    <label className="flex items-center gap-1 text-[11px] text-amber-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={t.isCorporateEntity}
                        onChange={e => updateEntity(t.id, 'isCorporateEntity', e.target.checked)}
                        className="rounded"
                      />
                      <span>Corporate Bank/Trust Co.</span>
                    </label>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={t.firstName}
                    onChange={e => updateEntity(t.id, 'firstName', e.target.value)}
                    placeholder="First Name / Officer"
                    className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-slate-200"
                  />
                  <input
                    type="text"
                    value={t.lastName}
                    onChange={e => updateEntity(t.id, 'lastName', e.target.value)}
                    placeholder="Last Name / Entity Name"
                    className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-slate-200"
                  />
                </div>
                <input
                  type="text"
                  value={t.streetAddress || ''}
                  onChange={e => updateEntity(t.id, 'streetAddress', e.target.value)}
                  placeholder="Street Address, City, State, Zip"
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-slate-200"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Successor Trustees & Beneficiaries Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {/* Successor Trustees */}
          <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">
                Successor Trustees
              </span>
              <button
                type="button"
                onClick={() => addEntity('SUCCESSOR_TRUSTEE', 'Successor', 'Fiduciary')}
                className="text-[10px] text-amber-400 hover:text-amber-300 flex items-center gap-0.5"
              >
                <Plus className="w-3 h-3" /> Add
              </button>
            </div>
            <p className="text-[10px] text-slate-400">
              {isB2B 
                ? 'B2B Priority sequencing enabled (1st alternate, 2nd alternate).' 
                : 'B2C Guardrail: At least one successor trustee required to avoid failure of trust.'}
            </p>
            {successors.map((st, idx) => (
              <div key={st.id} className="p-2 bg-slate-900 rounded border border-slate-800 space-y-1">
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span>Priority #{st.priority} Alternate</span>
                  <button type="button" onClick={() => removeEntity(st.id)} className="text-rose-400">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={st.firstName}
                    onChange={e => updateEntity(st.id, 'firstName', e.target.value)}
                    placeholder="First Name"
                    className="bg-slate-950 border border-slate-700 rounded px-2 py-0.5 text-slate-200"
                  />
                  <input
                    type="text"
                    value={st.lastName}
                    onChange={e => updateEntity(st.id, 'lastName', e.target.value)}
                    placeholder="Last Name"
                    className="bg-slate-950 border border-slate-700 rounded px-2 py-0.5 text-slate-200"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Primary Income Beneficiaries */}
          <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">
                Income Beneficiaries
              </span>
              <button
                type="button"
                onClick={() => addEntity('BENEFICIARY', 'Family', 'Beneficiary')}
                className="text-[10px] text-amber-400 hover:text-amber-300 flex items-center gap-0.5"
              >
                <Plus className="w-3 h-3" /> Add
              </button>
            </div>
            <p className="text-[10px] text-slate-400">
              Receives net income under UFIPA accounting split.
            </p>
            {beneficiaries.map(b => (
              <div key={b.id} className="p-2 bg-slate-900 rounded border border-slate-800 space-y-1">
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span>Income Beneficiary</span>
                  <button type="button" onClick={() => removeEntity(b.id)} className="text-rose-400">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={b.firstName}
                    onChange={e => updateEntity(b.id, 'firstName', e.target.value)}
                    placeholder="First Name"
                    className="bg-slate-950 border border-slate-700 rounded px-2 py-0.5 text-slate-200"
                  />
                  <input
                    type="text"
                    value={b.lastName}
                    onChange={e => updateEntity(b.id, 'lastName', e.target.value)}
                    placeholder="Last Name"
                    className="bg-slate-950 border border-slate-700 rounded px-2 py-0.5 text-slate-200"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Remainder Beneficiaries */}
          <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">
                Remainder Beneficiaries
              </span>
              <button
                type="button"
                onClick={() => addEntity('REMAINDERMAN', 'Descendants', 'Per Stirpes')}
                className="text-[10px] text-amber-400 hover:text-amber-300 flex items-center gap-0.5"
              >
                <Plus className="w-3 h-3" /> Add
              </button>
            </div>
            <p className="text-[10px] text-slate-400">
              Inherits Principal upon termination; prevents Doctrine of Merger.
            </p>
            {remaindermen.map(r => (
              <div key={r.id} className="p-2 bg-slate-900 rounded border border-slate-800 space-y-1">
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span>Remainder Class</span>
                  <button type="button" onClick={() => removeEntity(r.id)} className="text-rose-400">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={r.firstName}
                    onChange={e => updateEntity(r.id, 'firstName', e.target.value)}
                    placeholder="First Name"
                    className="bg-slate-950 border border-slate-700 rounded px-2 py-0.5 text-slate-200"
                  />
                  <input
                    type="text"
                    value={r.lastName}
                    onChange={e => updateEntity(r.id, 'lastName', e.target.value)}
                    placeholder="Last Name"
                    className="bg-slate-950 border border-slate-700 rounded px-2 py-0.5 text-slate-200"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Distribution Rules & Custom Clauses (B2B vs B2C) */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
        <div className="border-b border-slate-800 pb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 text-xs flex items-center justify-center font-bold">3</span>
              Fiduciary Distribution Standards (Relational Table: `distribution_rules`)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {isB2B 
                ? 'B2B Override: Law firms can inject custom clauses or select absolute discretion.' 
                : 'B2C Locked: HEMS ascertainable standard enforced to prevent IRS § 2041 general power of appointment traps.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
          {/* Distribution Standard */}
          <div className="space-y-2">
            <label className="block font-semibold text-slate-200">Standard of Distribution</label>
            <div className="space-y-2">
              <label className={`block p-3 rounded-lg border cursor-pointer ${
                trust.distributionRule.standard === 'HEMS'
                  ? 'bg-emerald-950/40 border-emerald-500/60 text-emerald-200'
                  : 'bg-slate-950 border-slate-800 text-slate-300'
              }`}>
                <div className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="distStandard"
                    checked={trust.distributionRule.standard === 'HEMS'}
                    onChange={() => setTrust(prev => ({ ...prev, distributionRule: { ...prev.distributionRule, standard: 'HEMS' } }))}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
                      HEMS Standard (IRS Ascertainable Safe Harbor)
                      <span className="text-[10px] bg-emerald-900/60 text-emerald-300 px-1.5 py-0.2 rounded border border-emerald-700/60">
                        {isB2B ? 'RECOMMENDED' : 'MANDATORY FOR B2C'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Health, Education, Maintenance, and Support under IRC § 2041(b)(1)(A).
                    </p>
                  </div>
                </div>
              </label>

              {/* Absolute Discretion (Warning/Unlocked) */}
              <label className={`block p-3 rounded-lg border cursor-pointer ${
                !isB2B ? 'opacity-50 cursor-not-allowed bg-slate-950 border-slate-850' :
                trust.distributionRule.standard === 'ABSOLUTE_DISCRETION'
                  ? 'bg-rose-950/40 border-rose-500/60 text-rose-200'
                  : 'bg-slate-950 border-slate-800 text-slate-300'
              }`}>
                <div className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="distStandard"
                    disabled={!isB2B}
                    checked={trust.distributionRule.standard === 'ABSOLUTE_DISCRETION'}
                    onChange={() => isB2B && setTrust(prev => ({ ...prev, distributionRule: { ...prev.distributionRule, standard: 'ABSOLUTE_DISCRETION' } }))}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-rose-400 flex items-center gap-1.5">
                      Absolute / Uncontrolled Discretion
                      {!isB2B ? (
                        <span className="text-[10px] bg-slate-800 text-slate-400 px-1.5 py-0.2 rounded border border-slate-700 flex items-center gap-1">
                          <Lock className="w-3 h-3" /> Locked in B2C
                        </span>
                      ) : (
                        <span className="text-[10px] bg-rose-900/60 text-rose-300 px-1.5 py-0.2 rounded border border-rose-700 font-bold">
                          TAX HAZARD
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {!isB2B 
                        ? 'Disabled for retail users to prevent accidental gross estate inclusion.' 
                        : 'Permitted in B2B mode when appointing an independent distribution trustee.'}
                    </p>
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* Custom Clause / B2B Override */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-200">
                Custom Fiduciary Provisions (`custom_clause`)
              </label>
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${
                isB2B ? 'bg-amber-950 text-amber-300 border border-amber-800' : 'bg-slate-800 text-slate-400'
              }`}>
                {isB2B ? 'Unlocked for Law Firms' : 'Locked in B2C Mode'}
              </span>
            </div>
            {isB2B ? (
              <textarea
                value={trust.distributionRule.customClause || ''}
                onChange={e => setTrust(prev => ({ ...prev, distributionRule: { ...prev.distributionRule, customClause: e.target.value } }))}
                placeholder="Law firm custom distribution language, special needs supplemental provisions, directed trustee instructions..."
                rows={4}
                className="w-full bg-slate-950 border border-amber-500/40 rounded-lg p-2.5 text-slate-200 text-xs font-mono focus:outline-none focus:border-amber-400"
              />
            ) : (
              <div className="bg-slate-950 p-4 rounded-lg border border-slate-800 text-slate-500 text-xs flex items-center gap-2">
                <Lock className="w-4 h-4 text-slate-600 shrink-0" />
                <span>
                  B2C Consumer Protection: Custom clause injection is restricted to prevent statutory errors and tax loopholes. Switch to B2B mode above to unlock custom drafting.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Advance Button */}
        <div className="pt-3 border-t border-slate-800 flex items-center justify-end">
          <button
            type="button"
            onClick={onAdvanceToRules}
            className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs tracking-wide shadow-md transition-all flex items-center gap-2"
          >
            Advance to Fiduciary Rules Engine Audit &rarr;
          </button>
        </div>
      </div>
    </div>
  );
};
