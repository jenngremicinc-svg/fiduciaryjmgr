import React, { useState } from 'react';
import { 
  BookOpen, 
  X, 
  Copy, 
  Check, 
  ShieldCheck, 
  FileText, 
  Scale, 
  Heart, 
  Building, 
  Home, 
  Award, 
  Users 
} from 'lucide-react';
import { CharitableProvisions } from '../templates/CharitableProvisions';
import { CorporateProvisions } from '../templates/CorporateProvisions';
import { RealEstateProvisions } from '../templates/RealEstateProvisions';
import { MaritalProvisions } from '../templates/MaritalProvisions';
import { BlendedFamilyProvisions } from '../templates/BlendedFamilyProvisions';
import { SpecialtyProvisions } from '../templates/specialtyProvisions';
import { TrustModel, TrustType } from '../types/trust';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  trust: TrustModel;
  onApplyTemplate: (trustType: TrustType, customClause?: string) => void;
}

interface SpecialtyClauseDef {
  id: string;
  type: TrustType;
  title: string;
  badge: string;
  statute: string;
  description: string;
  clauseText: string;
}

export const SpecialtyProvisionsModal: React.FC<Props> = ({
  isOpen,
  onClose,
  trust,
  onApplyTemplate
}) => {
  const [selectedId, setSelectedId] = useState<string>('crut');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!isOpen) return null;

  const clauses: SpecialtyClauseDef[] = [
    {
      id: 'crut',
      type: 'CRUT',
      title: 'Charitable Remainder Unitrust (CRUT)',
      badge: 'IRC § 664 COMPLIANCE',
      statute: 'Internal Revenue Code § 664 & Treas. Reg. § 1.664-3',
      description: 'Pays a fixed percentage (5% to 50%) of annual re-appraised asset value to income beneficiaries, with remainder vesting in a 501(c)(3) charity.',
      clauseText: CharitableProvisions.getCrutBoilerplate(trust.crutPayoutPercentage || 7)
    },
    {
      id: 'grat',
      type: 'GRAT',
      title: 'Grantor Retained Annuity Trust (GRAT)',
      badge: 'IRC § 2702 HURDLE RATE',
      statute: 'Internal Revenue Code § 2702 & Treas. Reg. § 25.2702-3',
      description: 'Transfers appreciating equity to heirs gift-tax free by paying Grantor an annuity pegged to the IRS Section 7520 benchmark rate.',
      clauseText: CorporateProvisions.getGratAnnuityClause(trust.gratTermYears || 5, trust.gratHurdleRate || 5.2)
    },
    {
      id: 'qprt',
      type: 'QPRT',
      title: 'Qualified Personal Residence Trust (QPRT)',
      badge: 'TREAS. REG. § 25.2702-5',
      statute: 'Internal Revenue Code § 2702(a)(3)(A)(ii)',
      description: 'Locks in discounted gift tax valuation on a primary residence while retaining rent-free living rights for a fixed term of years.',
      clauseText: RealEstateProvisions.getQprtResidenceClause(trust.qprtTermYears || 15)
    },
    {
      id: 'credit_shelter',
      type: 'CREDIT_SHELTER',
      title: 'Credit Shelter / AB Spousal Trust',
      badge: 'IRC § 2056 MARITAL DEDUCTION',
      statute: 'Internal Revenue Code § 2056 & § 2010 Unified Credit',
      description: 'Splits on the first spouse’s death into a Marital Trust (Trust A) and a Credit Shelter Bypass Trust (Trust B) to capture both unified exclusion amounts.',
      clauseText: MaritalProvisions.getCreditShelterAllocationLogic()
    },
    {
      id: 'qtip',
      type: 'QTIP',
      title: 'Qualified Terminable Interest Property (QTIP)',
      badge: 'IRC § 2056(b)(7) BLENDED FAMILIES',
      statute: 'Internal Revenue Code § 2056(b)(7)',
      description: 'Guarantees lifetime income to a surviving second spouse while freezing remainder inheritance exclusively for the Settlor’s children from a prior marriage.',
      clauseText: BlendedFamilyProvisions.getQtipSpousalClause()
    },
    {
      id: 'snt',
      type: 'SPECIAL_NEEDS',
      title: 'First-Party Special Needs Trust (SNT)',
      badge: '42 U.S.C. § 1396p(d)(4)(A)',
      statute: 'Social Security Act Title XIX & 42 U.S.C. § 1396p',
      description: 'Preserves Medicaid and SSI eligibility while authorizing supplemental disbursements for quality-of-life care, featuring mandatory state reimbursement provisions.',
      clauseText: SpecialtyProvisions.getSpecialNeedsPaybackClause(trust.governingLawState)
    },
    {
      id: 'ilit',
      type: 'ILIT',
      title: 'Irrevocable Life Insurance Trust (ILIT)',
      badge: 'IRC § 2503(b) CRUMMEY POWERS',
      statute: 'Internal Revenue Code § 2042 & § 2503(b)',
      description: 'Holds life insurance outside the taxable estate with strict 30-day Crummey withdrawal notices for annual gift tax exclusions.',
      clauseText: SpecialtyProvisions.getIlitCrummeyClause()
    },
    {
      id: 'protector',
      type: 'IRREVOCABLE_ASSET_PROTECTION',
      title: 'Independent Trust Protector Fiduciary Powers',
      badge: 'UNIFORM TRUST CODE § 808',
      statute: 'UTC § 808 & Restatement (Third) of Trusts § 64',
      description: 'Empowers an independent fiduciary protector to remove trustees, amend administrative clauses for tax laws, and veto improper distributions.',
      clauseText: SpecialtyProvisions.getTrustProtectorClause(trust.trustProtectorName || 'Independent Fiduciary Protector LLC')
    }
  ];

  const selectedClause = clauses.find(c => c.id === selectedId) || clauses[0];

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleApply = (c: SpecialtyClauseDef) => {
    onApplyTemplate(c.type, c.clauseText);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-100">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-white">Specialized Statutory Trust Clause Library</h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">
                  UTC • IRC § 664 • § 2702 • § 2056
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Institutional boilerplate library for high-net-worth estate planning, charitable giving, and asset protection
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Two-Column Layout */}
        <div className="grid grid-cols-1 md:grid-cols-12 flex-1 overflow-hidden divide-y md:divide-y-0 md:divide-x divide-slate-800">
          
          {/* Left Column: List of Clauses */}
          <div className="md:col-span-5 p-4 overflow-y-auto space-y-2 bg-slate-950/40">
            <div className="text-[11px] font-mono uppercase text-slate-400 tracking-wider mb-2">
              Statutory Template Classes ({clauses.length})
            </div>

            {clauses.map(c => {
              const isSelected = selectedId === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-all ${
                    isSelected
                      ? 'bg-slate-800/90 border-amber-500/60 shadow-md ring-1 ring-amber-500/20'
                      : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-100 line-clamp-1">{c.title}</span>
                    <span className="text-[9px] font-mono uppercase px-1.5 py-0.2 rounded bg-slate-950 text-amber-400 border border-slate-800 shrink-0">
                      {c.type}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono mt-1">
                    {c.badge}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Column: Clause Preview & Actions */}
          <div className="md:col-span-7 p-6 overflow-y-auto space-y-4 bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-base font-bold text-white font-serif">{selectedClause.title}</h4>
                <span className="text-[11px] font-mono text-amber-400 block mt-0.5">
                  Authority: {selectedClause.statute}
                </span>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                  {selectedClause.description}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => handleCopy(selectedClause.id, selectedClause.clauseText)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold shadow transition-all"
                >
                  {copiedId === selectedClause.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === selectedClause.id ? 'Copied' : 'Copy'}</span>
                </button>

                <button
                  onClick={() => handleApply(selectedClause)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs shadow transition-all"
                >
                  <span>Apply to Trust</span>
                </button>
              </div>
            </div>

            {/* Legal Text Viewer */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-mono uppercase text-slate-400">Statutory Boilerplate Clause:</span>
              <pre className="p-4 bg-slate-950 rounded-xl border border-slate-800 font-serif text-xs text-slate-300 leading-relaxed whitespace-pre-wrap selection:bg-amber-400 selection:text-slate-950">
                {selectedClause.clauseText}
              </pre>
            </div>

            <div className="p-3 bg-slate-800/40 rounded-xl border border-slate-700/60 text-[11px] text-slate-400 leading-relaxed">
              <span className="text-amber-400 font-semibold block mb-0.5">Fiduciary Drafting Warning:</span>
              Specialty clauses possess mandatory statutory constraints enforced by the TrustValidationEngine. Applying this template will update statutory validation rules for CRUT payout corridors, GRAT term hurdles, or QTIP spousal income guarantees.
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-950 flex items-center justify-between text-xs text-slate-400">
          <span className="font-mono text-[11px] text-slate-500">Uniform Fiduciary Template Registry 2026.11</span>
          <button onClick={onClose} className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-medium">
            Close Library
          </button>
        </div>

      </div>
    </div>
  );
};
