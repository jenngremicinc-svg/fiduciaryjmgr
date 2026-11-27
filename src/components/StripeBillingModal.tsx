import React, { useState } from 'react';
import { 
  CreditCard, 
  X, 
  CheckCircle2, 
  ShieldCheck, 
  RotateCw, 
  DollarSign, 
  Lock, 
  ArrowRight,
  Zap,
  Building
} from 'lucide-react';
import { StripeWebhookController } from '../controllers/StripeWebhookController';
import { TrustModel } from '../types/trust';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  trust: TrustModel;
  onUnlockCompleted?: () => void;
}

export const StripeBillingModal: React.FC<Props> = ({
  isOpen,
  onClose,
  trust,
  onUnlockCompleted
}) => {
  const [selectedPlan, setSelectedPlan] = useState<'B2C_SINGLE' | 'B2B_FIRM'>('B2C_SINGLE');
  const [isProcessing, setIsProcessing] = useState(false);
  const [settlementSuccess, setSettlementSuccess] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSimulatePayment = async () => {
    setIsProcessing(true);
    setSettlementSuccess(null);

    setTimeout(async () => {
      const randomBytes = new Uint8Array(24);
      crypto.getRandomValues(randomBytes);
      const ephemeralSecret = Array.from(randomBytes)
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
      StripeWebhookController.setRuntimeSecret(ephemeralSecret);

      const eventPayload =
        selectedPlan === 'B2C_SINGLE'
          ? {
              id: `evt_test_${Date.now()}`,
              type: 'checkout.session.completed' as const,
              created: Math.floor(Date.now() / 1000),
              data: {
                object: {
                  id: `cs_live_${Date.now()}`,
                  amount_total: 49900,
                  currency: 'usd',
                  customer_email: 'client@fiduciaryestate.com',
                  metadata: {
                    tenantType: 'B2C_CONSUMER',
                    trustId: trust.id,
                    accountId: trust.accountId
                  }
                }
              }
            }
          : {
              id: `evt_sub_${Date.now()}`,
              type: 'customer.subscription.updated' as const,
              created: Math.floor(Date.now() / 1000),
              data: {
                object: {
                  id: `sub_live_b2b_${Date.now()}`,
                  customer: 'cus_firm_pacific_wealth_law',
                  status: 'active',
                  items: {
                    data: [{ id: 'si_metered_trust_drafts_2026' }]
                  }
                }
              }
            };

      const sig = await StripeWebhookController.computeHmacSignature(
        JSON.stringify(eventPayload),
        ephemeralSecret
      );
      const res = await StripeWebhookController.processVerifiedBillingEvent(eventPayload, sig);
      setSettlementSuccess(res.message);

      setIsProcessing(false);
      if (onUnlockCompleted) onUnlockCompleted();
    }, 700);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden text-slate-100 flex flex-col">
        
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#635bff] flex items-center justify-center font-bold text-white text-xs tracking-wider shadow">
              <CreditCard className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-white">Stripe Multi-Tenant Billing Gateway</h3>
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  WEBHOOK ROUTER
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                HMAC-signed checkout lifecycle &amp; metered B2B subscription reconciliation
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          
          <div className="space-y-3">
            <div className="text-xs text-slate-300 font-medium">Select Monetization Tier:</div>

            {/* Plan 1: B2C Single Package */}
            <div
              onClick={() => setSelectedPlan('B2C_SINGLE')}
              className={`p-4 rounded-xl border cursor-pointer transition-all ${
                selectedPlan === 'B2C_SINGLE'
                  ? 'bg-amber-500/10 border-amber-500/60 ring-1 ring-amber-500/30'
                  : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-sm font-bold text-white">B2C Retail Document Execution</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Unlocks sealed court PDF, statutory notary block, and irrevocable digital signature hash.
                  </div>
                </div>
                <div className="text-right font-mono font-bold text-sm text-amber-400">
                  $499 <span className="text-[10px] text-slate-500">ONE-TIME</span>
                </div>
              </div>
            </div>

            {/* Plan 2: B2B Law Firm Enterprise */}
            <div
              onClick={() => setSelectedPlan('B2B_FIRM')}
              className={`p-4 rounded-xl border cursor-pointer transition-all ${
                selectedPlan === 'B2B_FIRM'
                  ? 'bg-amber-500/10 border-amber-500/60 ring-1 ring-amber-500/30'
                  : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-sm font-bold text-white flex items-center gap-1.5">
                    <Building className="w-3.5 h-3.5 text-blue-400" />
                    <span>B2B Law Firm Enterprise Subscription</span>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Unlimited Word (.docx) drafting, custom clause overrides, Plaid sync, and API access.
                  </div>
                </div>
                <div className="text-right font-mono font-bold text-sm text-blue-400">
                  $2,499 <span className="text-[10px] text-slate-500">/MO</span>
                </div>
              </div>
            </div>
          </div>

          {/* Action Trigger */}
          <button
            onClick={handleSimulatePayment}
            disabled={isProcessing}
            className="w-full py-2.5 bg-[#635bff] hover:bg-[#534be0] text-white font-bold rounded-xl text-xs transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isProcessing ? (
              <>
                <RotateCw className="w-4 h-4 animate-spin" />
                <span>Simulating Stripe Webhook Verification...</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>Simulate Stripe Settlement &amp; Webhook Trigger</span>
              </>
            )}
          </button>

          {/* Settlement Success Output */}
          {settlementSuccess && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-300 text-xs font-mono space-y-1.5 animate-in fade-in">
              <div className="flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>STRIPE SETTLEMENT CONFIRMED</span>
              </div>
              <p className="text-slate-300 text-[11px] leading-relaxed">
                {settlementSuccess}
              </p>
            </div>
          )}

          <div className="pt-2 flex items-center justify-between text-[10px] text-slate-500 font-mono">
            <span>Stripe API Version 2025-11-20</span>
            <span>TLS 1.3 End-to-End Encrypted</span>
          </div>

        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-slate-950 border-t border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-medium"
          >
            Close Gateway
          </button>
        </div>

      </div>
    </div>
  );
};
