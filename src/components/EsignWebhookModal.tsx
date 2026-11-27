import React, { useState, useEffect } from 'react';
import { Send, CheckCircle2, ShieldCheck, Play, Code2, RefreshCw } from 'lucide-react';
import { SigningWebhookService, WebhookEventPayload } from '../services/signingWebhookService';

interface Props {
  trustId: string;
  trustName: string;
  isExecuted: boolean;
  onExecutionCompleted: (executionDate: string) => void;
  onClose: () => void;
}

export const EsignWebhookModal: React.FC<Props> = ({
  trustId,
  trustName,
  isExecuted,
  onExecutionCompleted,
  onClose
}) => {
  const [currentStep, setCurrentStep] = useState<'IDLE' | 'SENT' | 'VIEWED' | 'SIGNED'>(
    isExecuted ? 'SIGNED' : 'IDLE'
  );
  const [ephemeralSecret] = useState<string>(() => {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
  });
  const [hmacHeader, setHmacHeader] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);

  const mockPayload: WebhookEventPayload = {
    envelopeId: `env-docusign-${Date.now().toString().slice(-6)}`,
    trustId: trustId,
    event: currentStep === 'IDLE' ? 'envelope-sent' : currentStep === 'SENT' ? 'recipient-viewed' : 'envelope-signed',
    timestamp: new Date().toISOString(),
    recipientEmail: 'eleanor.sterling@fiduciary.test',
    ipAddress: '198.51.100.42'
  };

  useEffect(() => {
    SigningWebhookService.setRuntimeSecret(ephemeralSecret);
    SigningWebhookService.generateSignature(JSON.stringify(mockPayload), ephemeralSecret).then(sig => {
      setHmacHeader(sig);
    });
  }, [currentStep, ephemeralSecret]);

  const handleSimulateWebhook = async (targetEvent: 'envelope-sent' | 'recipient-viewed' | 'envelope-signed') => {
    setIsProcessing(true);
    SigningWebhookService.setRuntimeSecret(ephemeralSecret);
    const payload: WebhookEventPayload = {
      ...mockPayload,
      event: targetEvent,
      timestamp: new Date().toISOString()
    };

    const sig = await SigningWebhookService.generateSignature(JSON.stringify(payload), ephemeralSecret);
    const isValid = await SigningWebhookService.verifyWebhook(payload, sig, ephemeralSecret);

    if (isValid) {
      if (targetEvent === 'envelope-sent') setCurrentStep('SENT');
      if (targetEvent === 'recipient-viewed') setCurrentStep('VIEWED');
      if (targetEvent === 'envelope-signed') {
        setCurrentStep('SIGNED');
        await SigningWebhookService.processSigningEvent(payload, onExecutionCompleted, sig);
      }
      setStatusMessage(`Webhook Event "${targetEvent}" verified via HMAC SHA-256 and successfully processed.`);
    } else {
      setStatusMessage('Webhook Signature Mismatch! Rejected.');
    }
    setIsProcessing(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 text-xs text-slate-200 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg">
              <Send className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                E-Signature Webhook State Machine Router
              </h3>
              <p className="text-[11px] text-slate-400">
                POST /api/v1/webhooks/esignature (DocuSign / HelloSign HMAC-SHA256 Handler)
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">✕</button>
        </div>

        {/* State Machine Step Tracker */}
        <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
          <div className="flex items-center justify-between relative">
            <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-slate-800 -translate-y-1/2 z-0" />

            {[
              { id: 'IDLE', label: '1. Draft Ready' },
              { id: 'SENT', label: '2. Envelope Sent' },
              { id: 'VIEWED', label: '3. Recipient Viewed' },
              { id: 'SIGNED', label: '4. Fully Executed' }
            ].map((step, idx) => {
              const active = 
                currentStep === step.id || 
                (currentStep === 'SENT' && idx <= 1) || 
                (currentStep === 'VIEWED' && idx <= 2) || 
                (currentStep === 'SIGNED');

              return (
                <div key={step.id} className="relative z-10 flex flex-col items-center">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs transition-colors ${
                    active ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/30' : 'bg-slate-800 text-slate-400'
                  }`}>
                    {active ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                  </div>
                  <span className={`text-[11px] mt-1.5 font-medium ${active ? 'text-emerald-300 font-semibold' : 'text-slate-500'}`}>
                    {step.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Webhook Header & JSON Payload View */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-mono text-slate-400 flex items-center gap-1.5">
              <Code2 className="w-3.5 h-3.5 text-amber-400" />
              Incoming HTTP Header: <strong className="text-purple-300">x-provider-signature</strong>
            </span>
            <span className="text-emerald-400 font-mono text-[10px] flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" /> HMAC-SHA256 Ready
            </span>
          </div>

          <div className="bg-slate-950 p-2.5 rounded border border-slate-800 font-mono text-[10px] text-purple-300 truncate select-all">
            {hmacHeader || 'Generating HMAC signature...'}
          </div>

          <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 font-mono text-[11px] text-slate-300">
            <pre className="text-slate-300 whitespace-pre-wrap">
              {JSON.stringify(mockPayload, null, 2)}
            </pre>
          </div>
        </div>

        {/* Action Controls */}
        <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-slate-400">
            {statusMessage && <span className="text-emerald-300">{statusMessage}</span>}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => handleSimulateWebhook('envelope-sent')}
              className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
            >
              Simulate: Sent
            </button>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => handleSimulateWebhook('recipient-viewed')}
              className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
            >
              Simulate: Viewed
            </button>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => handleSimulateWebhook('envelope-signed')}
              className="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              Trigger: Envelope Signed (Execute)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
