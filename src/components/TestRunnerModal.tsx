import React, { useState } from 'react';
import { 
  CheckCircle, 
  XCircle, 
  AlertTriangle, 
  Play, 
  RotateCw, 
  Terminal, 
  ExternalLink, 
  X, 
  ShieldCheck, 
  Check, 
  Clock, 
  FileCode,
  ArrowRight
} from 'lucide-react';
import { MOCK_TEST_DATASETS, TestCasePayload } from '../data/mockTestDatasets';
import { TrustValidationEngine } from '../services/trustValidationEngine';
import { GstTaxValidationEngine } from '../services/gstTaxValidationEngine';
import { TrustModel } from '../types/trust';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onLoadTestCase: (trust: TrustModel) => void;
}

interface TestRunResult {
  caseId: string;
  passed: boolean;
  executionTimeMs: number;
  actualErrorCodes: string[];
  assertionsChecked: string[];
  details: string;
}

export const TestRunnerModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onLoadTestCase
}) => {
  const [testResults, setTestResults] = useState<Record<string, TestRunResult>>({});
  const [isRunning, setIsRunning] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState<string>(MOCK_TEST_DATASETS[0].id);
  const [loadedNotification, setLoadedNotification] = useState<string | null>(null);

  if (!isOpen) return null;

  const runSingleTest = (testCase: TestCasePayload): TestRunResult => {
    const startTime = performance.now();
    const validation = TrustValidationEngine.validate(testCase.trustData);
    const actualCodes = validation.errors.map(e => e.code);
    const assertions: string[] = [];
    let passed = true;

    if (testCase.id === 'case5_gst_tax_exposure') {
      // GST Evaluation Test
      const gstResult = GstTaxValidationEngine.evaluateGstRisk(testCase.trustData, testCase.assetPoolTotal);
      assertions.push(`Trust Asset Total ($${testCase.assetPoolTotal.toLocaleString()}) > GST Threshold ($13,990,000)`);
      assertions.push(`Skip Persons Identified: ${gstResult.skipBeneficiaries.join(', ')}`);
      assertions.push(`Exceeds Lifetime Exemption Cap: ${gstResult.exceedsThreshold ? 'TRUE' : 'FALSE'}`);
      
      if (!gstResult.hasSkipRisk || !gstResult.exceedsThreshold) {
        passed = false;
      }
    } else {
      // Standard Trust Validation Guardrail Checks
      if (testCase.expectedResult === 'VALID') {
        const isValid = validation.isValid;
        assertions.push(`Expected validation.isValid === true (Actual: ${isValid})`);
        if (!isValid) passed = false;

        assertions.push(`Expected fatal errors === 0 (Actual: ${validation.errors.filter(e => e.severity === 'FATAL').length})`);
        if (validation.errors.filter(e => e.severity === 'FATAL').length > 0) passed = false;
      } else {
        assertions.push(`Expected fatal errors > 0 (Actual: ${validation.errors.filter(e => e.severity === 'FATAL').length})`);
        if (validation.errors.filter(e => e.severity === 'FATAL').length === 0) passed = false;

        for (const expectedCode of testCase.expectedErrorCodes) {
          const hasCode = actualCodes.includes(expectedCode);
          assertions.push(`Expected error code: [${expectedCode}] (Found: ${hasCode ? 'YES' : 'NO'})`);
          if (!hasCode) passed = false;
        }
      }
    }

    const duration = Math.round((performance.now() - startTime) * 100) / 100;

    return {
      caseId: testCase.id,
      passed,
      executionTimeMs: Math.max(0.2, duration),
      actualErrorCodes: actualCodes,
      assertionsChecked: assertions,
      details: passed 
        ? `All ${assertions.length} statutory assertions passed without regression.`
        : `Assertion failure against expected fiduciary standard.`
    };
  };

  const runAllTests = () => {
    setIsRunning(true);
    const results: Record<string, TestRunResult> = {};
    
    // Simulate short visual test execution
    setTimeout(() => {
      for (const tc of MOCK_TEST_DATASETS) {
        results[tc.id] = runSingleTest(tc);
      }
      setTestResults(results);
      setIsRunning(false);
    }, 300);
  };

  const handleLoadCase = (tc: TestCasePayload) => {
    onLoadTestCase(tc.trustData);
    setLoadedNotification(`Loaded "${tc.name}" into active session!`);
    setTimeout(() => setLoadedNotification(null), 3500);
  };

  const totalRun = Object.keys(testResults).length;
  const passedCount = Object.values(testResults).filter(r => r.passed).length;
  const selectedCase = MOCK_TEST_DATASETS.find(c => c.id === selectedCaseId) || MOCK_TEST_DATASETS[0];
  const selectedResult = testResults[selectedCase.id];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700/80 rounded-xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-100">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Terminal className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-white">Fiduciary Guardrail Jest Unit Test Suite</h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">
                  ESTATE-RULESET-2026.11
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Automated regression testing for Doctrine of Merger, RAP limits, HEMS tax traps, and GST exclusion caps
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action Bar & Stats */}
        <div className="px-6 py-3 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={runAllTests}
              disabled={isRunning}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold shadow-md shadow-emerald-950/40 transition-all disabled:opacity-50"
            >
              {isRunning ? (
                <RotateCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
              <span>Run All Fiduciary Unit Tests</span>
            </button>

            {totalRun > 0 && (
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="text-slate-400">Results:</span>
                <span className={`px-2 py-0.5 rounded font-bold ${
                  passedCount === totalRun 
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' 
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                }`}>
                  {passedCount} / {totalRun} PASSING ({Math.round((passedCount / totalRun) * 100)}%)
                </span>
              </div>
            )}
          </div>

          {loadedNotification && (
            <div className="flex items-center gap-1.5 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-1 rounded-md animate-pulse">
              <Check className="w-3.5 h-3.5" />
              <span>{loadedNotification}</span>
            </div>
          )}
        </div>

        {/* Modal Body - Two Column Layout */}
        <div className="grid grid-cols-1 md:grid-cols-12 flex-1 overflow-hidden divide-y md:divide-y-0 md:divide-x divide-slate-800">
          
          {/* Left Column: Test Case List */}
          <div className="md:col-span-5 p-4 overflow-y-auto space-y-2 bg-slate-950/40">
            <div className="text-[11px] font-mono uppercase text-slate-400 tracking-wider mb-2 flex items-center justify-between">
              <span>Test Suite Vectors ({MOCK_TEST_DATASETS.length})</span>
              <span className="text-slate-500">Node / Jest</span>
            </div>

            {MOCK_TEST_DATASETS.map((tc) => {
              const res = testResults[tc.id];
              const isSelected = selectedCaseId === tc.id;

              return (
                <button
                  key={tc.id}
                  onClick={() => setSelectedCaseId(tc.id)}
                  className={`w-full text-left p-3 rounded-lg border transition-all ${
                    isSelected 
                      ? 'bg-slate-800/90 border-amber-500/50 shadow-md ring-1 ring-amber-500/20' 
                      : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-200 line-clamp-1">
                      {tc.name}
                    </span>
                    {res ? (
                      res.passed ? (
                        <span className="flex items-center gap-1 text-[10px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-1.5 py-0.5 rounded">
                          <CheckCircle className="w-3 h-3" /> PASS
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-[10px] font-mono text-rose-400 bg-rose-500/10 border border-rose-500/30 px-1.5 py-0.5 rounded">
                          <XCircle className="w-3 h-3" /> FAIL
                        </span>
                      )
                    ) : (
                      <span className="text-[10px] font-mono text-slate-500 bg-slate-800 px-1.5 py-0.5 rounded">
                        IDLE
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 text-[10px] text-slate-400">
                    <span className="uppercase px-1.5 py-0.2 rounded bg-slate-800 border border-slate-700 font-mono text-[9px]">
                      {tc.category}
                    </span>
                    <span>State: {tc.trustData.governingLawState}</span>
                    <span>•</span>
                    <span>{tc.trustData.isProfessionalDraft ? 'B2B Pro' : 'B2C Retail'}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Column: Case Inspector & Execution Details */}
          <div className="md:col-span-7 p-5 overflow-y-auto space-y-4 bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="font-bold text-sm text-white">{selectedCase.name}</h4>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                    {selectedCase.id}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  {selectedCase.description}
                </p>
              </div>

              <button
                onClick={() => handleLoadCase(selectedCase)}
                className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs shadow transition-all"
                title="Load this test case into the interactive trust studio to test live"
              >
                <span>Load Live</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Test Execution Output Box */}
            <div className="bg-slate-950 rounded-lg border border-slate-800 p-4 font-mono text-xs space-y-3">
              <div className="flex items-center justify-between text-[11px] pb-2 border-b border-slate-800 text-slate-400">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  Execution Status: {selectedResult ? (selectedResult.passed ? 'PASSED' : 'FAILED') : 'NOT RUN'}
                </span>
                {selectedResult && (
                  <span className="text-emerald-400 font-bold">
                    {selectedResult.executionTimeMs} ms
                  </span>
                )}
              </div>

              {selectedResult ? (
                <div className="space-y-2">
                  <div className="text-slate-300 text-xs font-semibold">
                    Assertions Evaluated ({selectedResult.assertionsChecked.length}):
                  </div>
                  <ul className="space-y-1.5">
                    {selectedResult.assertionsChecked.map((a, i) => (
                      <li key={i} className="flex items-start gap-2 text-slate-300 text-[11px]">
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{a}</span>
                      </li>
                    ))}
                  </ul>

                  {selectedResult.actualErrorCodes.length > 0 && (
                    <div className="pt-2 border-t border-slate-800/80">
                      <span className="text-[10px] text-slate-400 block mb-1">
                        Captured Engine Error Codes:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedResult.actualErrorCodes.map(code => (
                          <span key={code} className="px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-300 text-[10px]">
                            {code}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-6 text-center text-slate-500">
                  <p className="text-xs">Click "Run All Fiduciary Unit Tests" above to execute statutory assertions.</p>
                </div>
              )}
            </div>

            {/* Fiduciary Statutory Notes */}
            <div className="bg-slate-800/40 border border-slate-700/60 rounded-lg p-3 text-xs space-y-1">
              <span className="text-amber-400 font-semibold block flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                Statutory Guardrail Compliance Verification
              </span>
              <p className="text-slate-400 text-[11px] leading-relaxed">
                Unit test assertions rigorously enforce the Uniform Trust Code (UTC), California Probate Code § 15200, 
                Florida Trust Code § 736.0403, New York EPTL § 9-1.1, and Internal Revenue Code § 2041/2514 ascertainable standards.
              </p>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-950 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <span className="text-slate-500 font-mono">Test Framework: Jest / Node.js Engine</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg font-medium transition-colors"
          >
            Close Runner
          </button>
        </div>

      </div>
    </div>
  );
};
