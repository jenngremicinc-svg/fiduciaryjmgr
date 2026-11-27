import React, { useState } from 'react';
import { 
  Copy, 
  Check, 
  Download, 
  Printer, 
  ScrollText, 
  FileText,
  Lock, 
  Unlock, 
  Send, 
  UserCheck, 
  ShieldCheck,
  Scale
} from 'lucide-react';
import { TrustModel } from '../types/trust';
import { STATE_STATUTORY_PROFILES } from '../data/statutoryRules';
import { SignatureBlockEngine } from '../services/signatureBlockEngine';
import { DocxSynthesisService } from '../services/docxSynthesisService';
import { CharitableProvisions } from '../templates/CharitableProvisions';
import { CorporateProvisions } from '../templates/CorporateProvisions';
import { RealEstateProvisions } from '../templates/RealEstateProvisions';
import { MaritalProvisions } from '../templates/MaritalProvisions';
import { BlendedFamilyProvisions } from '../templates/BlendedFamilyProvisions';
import { SpecialtyProvisions } from '../templates/specialtyProvisions';
import { AllowanceEnforcementEngine } from '../services/AllowanceEnforcementEngine';
import { KbaModal } from './KbaModal';
import { EsignWebhookModal } from './EsignWebhookModal';
import { IrsSs4Modal } from './IrsSs4Modal';

interface Props {
  trust: TrustModel;
  onExecutionCompleted: (executionDate: string) => void;
  onAdvanceToFunding: () => void;
}

export const DocumentCompilerView: React.FC<Props> = ({
  trust,
  onExecutionCompleted,
  onAdvanceToFunding
}) => {
  const [copied, setCopied] = useState(false);
  const [showKbaModal, setShowKbaModal] = useState(false);
  const [showWebhookModal, setShowWebhookModal] = useState(false);
  const [showSs4Modal, setShowSs4Modal] = useState(false);
  const [isGeneratingDocx, setIsGeneratingDocx] = useState(false);

  const stateProfile = STATE_STATUTORY_PROFILES[trust.governingLawState] || STATE_STATUTORY_PROFILES.UTC_DEFAULT;
  const settlors = trust.entities.filter(e => e.role === 'SETTLOR');
  const trustees = trust.entities.filter(e => e.role === 'PRIMARY_TRUSTEE');
  const successors = trust.entities.filter(e => e.role === 'SUCCESSOR_TRUSTEE').sort((a, b) => a.priority - b.priority);
  const beneficiaries = trust.entities.filter(e => e.role === 'BENEFICIARY');
  const remaindermen = trust.entities.filter(e => e.role === 'REMAINDERMAN');

  const settlorNames = settlors.map(s => `${s.firstName} ${s.lastName}`).join(', ');
  const trusteeNames = trustees.map(t => `${t.firstName} ${t.lastName}${t.isCorporateEntity ? ' (Corporate Fiduciary)' : ''}`).join(', ');
  const successorNames = successors.map(s => `${s.firstName} ${s.lastName} (Priority #${s.priority})`).join(', ');
  const beneficiaryNames = beneficiaries.map(b => `${b.firstName} ${b.lastName}`).join(', ');
  const remainderNames = remaindermen.map(r => `${r.firstName} ${r.lastName}`).join(', ');

  const notaryBlock = SignatureBlockEngine.generateStateNotaryBlock(trust.governingLawState, settlors, trustees);

  // Specialized Provisions text based on trust type
  let specializedArticle = '';
  if (trust.type === 'CRUT') {
    specializedArticle = `\n${CharitableProvisions.getCrutBoilerplate(trust.crutPayoutPercentage || 5)}\n`;
  } else if (trust.type === 'GRAT') {
    specializedArticle = `\n${CorporateProvisions.getGratAnnuityClause(trust.gratTermYears || 2, trust.gratHurdleRate || 5.2)}\n`;
  } else if (trust.type === 'QPRT') {
    specializedArticle = `\n${RealEstateProvisions.getQprtResidenceClause(trust.qprtTermYears || 10)}\n`;
  } else if (trust.type === 'CREDIT_SHELTER') {
    specializedArticle = `\n${MaritalProvisions.getCreditShelterAllocationLogic()}\n`;
  } else if (trust.type === 'QTIP') {
    specializedArticle = `\n${BlendedFamilyProvisions.getQtipSpousalClause()}\n`;
  } else if (trust.type === 'SPECIAL_NEEDS') {
    specializedArticle = `\n${SpecialtyProvisions.getSpecialNeedsPaybackClause(trust.governingLawState)}\n`;
  } else if (trust.type === 'ILIT') {
    specializedArticle = `\n${SpecialtyProvisions.getIlitCrummeyClause()}\n`;
  }

  const allowancesArticle = AllowanceEnforcementEngine.compileAllowanceClauses(trust.allowances || []);
  const trustProtectorArticle = trust.trustProtectorName 
    ? `\n${SpecialtyProvisions.getTrustProtectorClause(trust.trustProtectorName)}\n` 
    : '';

  const fullText = `================================================================================
${trust.name.toUpperCase()}
A ${trust.type.replace(/_/g, ' ')}
Governing Jurisdiction: State of ${stateProfile.name}
Statutory Code Baseline: ${stateProfile.governingCodeName}
Tenancy Mode: ${trust.isProfessionalDraft ? 'B2B Professional Legal Draft' : 'B2C Consumer Execution Standard'}
================================================================================

This Trust Indenture is made and entered into this ${new Date(trust.executionDate || Date.now()).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}, by and between:

SETTLOR(S): ${settlorNames || '[Settlor Name]'}
TRUSTEE(S): ${trusteeNames || '[Primary Trustee Name]'}

RECITALS & PURPOSE
WHEREAS, the Settlor desires to create a legal fiduciary trust for the preservation, prudent investment, and distribution of assets, and has delivered to the Trustee the initial trust corpus set forth in Schedule A; and
WHEREAS, the Trustee accepts such conveyance and agrees to hold, administer, and distribute trust property under the statutory fiduciary standards of ${stateProfile.governingCodeName}.

ARTICLE I: IDENTIFICATION OF PARTIES & BENEFICIARIES
Section 1.1. Settlor: ${settlorNames}.
Section 1.2. Primary Trustee: ${trusteeNames}.
Section 1.3. Successor Trustees: In the event of death, resignation, or incapacity of the Primary Trustee, the following shall serve in priority order:
  ${successorNames || 'Successor Trustees designated in Schedule'}.
Section 1.4. Primary Income Beneficiaries: ${beneficiaryNames}.
Section 1.5. Remainder Beneficiaries: ${remainderNames}.

ARTICLE II: FIDUCIARY DISTRIBUTION & HEMS ASCERTAINABLE STANDARDS
${trust.distributionRule.customClause 
  ? `Section 2.1. B2B Custom Distribution Clause:
${trust.distributionRule.customClause}`
  : `Section 2.1. HEMS Ascertainable Standard (IRC § 2041 Safe Harbor):
The Trustee shall distribute to or for the benefit of the Beneficiary (${beneficiaryNames}) so much of the net income and principal as necessary for the Beneficiary's Health, Education, Maintenance, and Support (the "HEMS Standard"). 
STATUTORY TAX COMPLIANCE NOTICE: This power is an ascertainable standard under Sections 2041(b)(1)(A) and 2514(c)(1) of the Internal Revenue Code and Treasury Regulations § 20.2041-1(c)(2). In no event shall any Trustee exercise discretionary power to discharge their own legal support obligations or for comfort, happiness, or unrestrained welfare.`
}

ARTICLE III: UNIFORM PRINCIPAL AND INCOME ACT (UFIPA) SUB-LEDGERS
Section 3.1. Dual Ledger Accounting Mandate:
The Trustee shall maintain dual sub-ledgers strictly segregating Principal and Income under ${stateProfile.governingCodeName}.
(a) Corporate cash dividends, municipal interest, and ordinary rental receipts shall be allocated 100% to the Income Ledger for current distribution.
(b) Stock sale proceeds, capital gains, property liquidations, and return of capital shall be allocated 100% to the Principal Ledger to preserve the corpus for Remainder Beneficiaries.
(c) Ordinary recurring expenses and 50% of annual trustee fees shall be charged to Income; capital improvements and 50% of trustee fees shall be charged to Principal (UFIPA § 501 / § 502).

ARTICLE IV: RULE AGAINST PERPETUITIES (STATUTORY SAVINGS CLAUSE)
Section 4.1. Statutory Termination Limit (${stateProfile.rapRule.statutoryRef}):
${stateProfile.rapRule.sampleRAPClause}
${specializedArticle}
${allowancesArticle ? `\n${allowancesArticle}\n` : ''}
${trustProtectorArticle}
ARTICLE IX: STATUTORY FIDUCIARY POWERS (UPIA & PRUDENT INVESTOR RULE)
The Trustee shall hold all statutory fiduciary powers granted under ${stateProfile.probateCodeRef} and the Uniform Prudent Investor Act (${stateProfile.upiaRef}), including full power to buy, sell, exchange, lease, mortgage, pledge, and delegate investment functions without prior court decree.

${notaryBlock}
`;

  const handleCopy = () => {
    navigator.clipboard.writeText(fullText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadDocx = async () => {
    setIsGeneratingDocx(true);
    try {
      await DocxSynthesisService.downloadDocx(trust);
    } catch (err) {
      console.error('Docx generation error:', err);
    } finally {
      setIsGeneratingDocx(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto py-6 px-4">
      {/* Top Controller Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-400">
                Document Synthesis Engine
              </span>
              <span className={`text-[10px] px-2 py-0.5 rounded font-mono border font-bold uppercase ${
                trust.isProfessionalDraft
                  ? 'bg-amber-950 text-amber-300 border-amber-800'
                  : 'bg-blue-950 text-blue-300 border-blue-800'
              }`}>
                {trust.isProfessionalDraft ? 'B2B Word (.docx) Format' : 'B2C Sealed PDF Format'}
              </span>
              {trust.isExecuted && (
                <span className="text-[10px] bg-emerald-950 text-emerald-300 border border-emerald-800 px-2 py-0.5 rounded font-mono font-bold flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> EXECUTED &amp; SEALED
                </span>
              )}
            </div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ScrollText className="w-5 h-5 text-amber-400" />
              {trust.name}
            </h2>
            <p className="text-xs text-slate-400">
              State-aware notary blocks, California Probate Code § 15200 warning box, Florida 2-witness attestation, and anti-orphan page layout rules.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Word DOCX Download for B2B */}
            {trust.isProfessionalDraft ? (
              <button
                onClick={handleDownloadDocx}
                disabled={isGeneratingDocx}
                className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center gap-1.5 shadow transition-colors"
                title="Download editable Microsoft Word .docx file with law firm headers and tokenized open XML structure"
              >
                <FileText className="w-4 h-4" />
                {isGeneratingDocx ? 'Generating Word DOCX...' : 'Download B2B (.docx)'}
              </button>
            ) : (
              <button
                onClick={() => window.print()}
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center gap-1.5 shadow transition-colors"
              >
                <Lock className="w-4 h-4" />
                Print / Save Sealed PDF
              </button>
            )}

            <button
              onClick={handleCopy}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 font-medium transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Text'}
            </button>

            <button
              onClick={() => window.print()}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 font-medium transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
        </div>

        {/* Enterprise Fiduciary Gateway Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
          <button
            onClick={() => setShowKbaModal(true)}
            className="p-2.5 rounded-lg bg-slate-950 border border-purple-800/60 hover:border-purple-600 text-purple-300 flex items-center justify-between text-left transition-all"
          >
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-purple-400" />
              <div>
                <div className="font-semibold text-white">KBA Identity Gateway</div>
                <div className="text-[10px] text-slate-400">Knowledge-Based Challenge</div>
              </div>
            </div>
            <span className="text-[10px] font-mono text-purple-400">Launch &rarr;</span>
          </button>

          <button
            onClick={() => setShowWebhookModal(true)}
            className="p-2.5 rounded-lg bg-slate-950 border border-emerald-800/60 hover:border-emerald-600 text-emerald-300 flex items-center justify-between text-left transition-all"
          >
            <div className="flex items-center gap-2">
              <Send className="w-4 h-4 text-emerald-400" />
              <div>
                <div className="font-semibold text-white">E-Sign Webhook Router</div>
                <div className="text-[10px] text-slate-400">DocuSign / HelloSign HMAC</div>
              </div>
            </div>
            <span className="text-[10px] font-mono text-emerald-400">
              {trust.isExecuted ? 'Executed' : 'Simulate &rarr;'}
            </span>
          </button>

          <button
            onClick={() => setShowSs4Modal(true)}
            className="p-2.5 rounded-lg bg-slate-950 border border-amber-800/60 hover:border-amber-600 text-amber-300 flex items-center justify-between text-left transition-all"
          >
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-amber-400" />
              <div>
                <div className="font-semibold text-white">IRS Form SS-4 (EIN)</div>
                <div className="text-[10px] text-slate-400">Irrevocable Tax ID Map</div>
              </div>
            </div>
            <span className="text-[10px] font-mono text-amber-400">Generate &rarr;</span>
          </button>
        </div>
      </div>

      {/* Execution Ready Document Paper View */}
      <div className="bg-white text-slate-900 rounded-xl p-8 sm:p-12 shadow-2xl border border-slate-300 font-serif leading-relaxed text-sm selection:bg-amber-200">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="text-center space-y-2 border-b-2 border-slate-900 pb-6">
            <h1 className="text-xl sm:text-2xl font-black uppercase tracking-wider font-serif">
              Declaration of Trust
            </h1>
            <h2 className="text-base font-bold text-slate-800">
              {trust.name.toUpperCase()}
            </h2>
            <div className="text-xs text-slate-600 font-sans tracking-wide">
              Governed under {stateProfile.name} Law • {stateProfile.governingCodeName}
            </div>
            <div className="text-xs text-slate-500 font-sans">
              Execution Date: {new Date(trust.executionDate || Date.now()).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
            </div>
          </div>

          <div className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-800 bg-slate-50 p-6 rounded border border-slate-200 overflow-x-auto">
            {fullText}
          </div>
        </div>
      </div>

      {/* Advance to Funding Module Button */}
      <div className="flex items-center justify-between p-4 bg-slate-900 border border-slate-800 rounded-xl">
        <div>
          <h4 className="text-sm font-semibold text-white">Next Step: Trust Funding Interface</h4>
          <p className="text-xs text-slate-400">
            A trust is completely useless if it is empty. Generate the UTC § 1013 Certificate of Trust and deed instructions.
          </p>
        </div>
        <button
          onClick={onAdvanceToFunding}
          className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md transition-all flex items-center gap-1.5"
        >
          Proceed to Trust Funding &rarr;
        </button>
      </div>

      {/* Modals */}
      {showKbaModal && (
        <KbaModal
          entityName={trustees[0]?.firstName ? `${trustees[0].firstName} ${trustees[0].lastName}` : 'Acting Trustee'}
          onVerificationSuccess={(token) => {
            setShowKbaModal(false);
          }}
          onClose={() => setShowKbaModal(false)}
        />
      )}

      {showWebhookModal && (
        <EsignWebhookModal
          trustId={trust.id}
          trustName={trust.name}
          isExecuted={trust.isExecuted}
          onExecutionCompleted={(date) => {
            onExecutionCompleted(date);
          }}
          onClose={() => setShowWebhookModal(false)}
        />
      )}

      {showSs4Modal && (
        <IrsSs4Modal
          trust={trust}
          onClose={() => setShowSs4Modal(false)}
        />
      )}
    </div>
  );
};
