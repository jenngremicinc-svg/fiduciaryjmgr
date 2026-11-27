import React, { useState } from 'react';
import { ShieldCheck, CheckCircle2, AlertTriangle, UserCheck, Lock } from 'lucide-react';
import { KbaService } from '../services/kbaService';
import { KbaQuestion } from '../types/trust';

interface Props {
  entityName: string;
  onVerificationSuccess: (sessionToken: string) => void;
  onClose: () => void;
}

export const KbaModal: React.FC<Props> = ({ entityName, onVerificationSuccess, onClose }) => {
  const [questions] = useState<KbaQuestion[]>(() => KbaService.generateKbaChallenge(entityName));
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<{ passed: boolean; score: number; sessionToken?: string; failureReason?: string } | null>(null);

  const handleSelectAnswer = (questionId: string, optionIndex: number) => {
    setAnswers(prev => ({ ...prev, [questionId]: optionIndex }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const evaluation = KbaService.evaluateChallenge(answers, questions);
    setResult(evaluation);
    if (evaluation.passed && evaluation.sessionToken) {
      setTimeout(() => {
        onVerificationSuccess(evaluation.sessionToken!);
      }, 1200);
    }
  };

  const allAnswered = questions.every(q => answers[q.id] !== undefined);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 text-xs text-slate-200 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-purple-500/20 text-purple-400 rounded-lg">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                Knowledge-Based Authentication (KBA) Gateway
              </h3>
              <p className="text-[11px] text-slate-400">
                Statutory Identity Challenge prior to Electronic Execution
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">✕</button>
        </div>

        <div className="bg-purple-950/30 border border-purple-800/50 rounded-lg p-3 text-[11px] text-purple-200 flex items-start gap-2">
          <Lock className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
          <span>
            Under fiduciary liability standards, signatory identity must be verified against public record credit and property bureaus before unlocking legal signature lines for <strong>{entityName}</strong>.
          </span>
        </div>

        {!result ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            {questions.map((q, qIndex) => (
              <div key={q.id} className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2">
                <div className="font-semibold text-slate-200">
                  {qIndex + 1}. {q.question}
                </div>
                <div className="space-y-1.5 pt-1">
                  {q.options.map((opt, optIndex) => (
                    <label
                      key={optIndex}
                      className={`block p-2 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                        answers[q.id] === optIndex
                          ? 'bg-purple-950/60 border-purple-500 text-purple-200 font-medium'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`question-${q.id}`}
                          checked={answers[q.id] === optIndex}
                          onChange={() => handleSelectAnswer(q.id, optIndex)}
                          className="text-purple-600"
                        />
                        <span>{opt}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            ))}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded bg-slate-800 text-slate-300 hover:text-white text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!allAnswered}
                className={`px-4 py-2 rounded text-xs font-bold transition-all shadow ${
                  allAnswered
                    ? 'bg-purple-600 hover:bg-purple-500 text-white'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                Submit Identity Challenge
              </button>
            </div>
          </form>
        ) : (
          <div className="py-4 text-center space-y-3">
            {result.passed ? (
              <div className="space-y-2">
                <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 mx-auto flex items-center justify-center">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <h4 className="text-sm font-bold text-emerald-400">
                  Identity Successfully Verified (Score: {result.score}%)
                </h4>
                <p className="text-xs text-slate-300">
                  KBA Session Token generated: <span className="font-mono text-emerald-300">{result.sessionToken}</span>
                </p>
                <p className="text-[11px] text-slate-400">
                  Fiduciary signing credentials unlocked. Closing window...
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="w-12 h-12 rounded-full bg-rose-500/20 text-rose-400 mx-auto flex items-center justify-center">
                  <AlertTriangle className="w-7 h-7" />
                </div>
                <h4 className="text-sm font-bold text-rose-400">
                  Authentication Challenge Failed (Score: {result.score}%)
                </h4>
                <p className="text-xs text-slate-300">
                  {result.failureReason}
                </p>
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="px-4 py-1.5 rounded bg-slate-800 text-white text-xs"
                >
                  Retry Challenge
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
