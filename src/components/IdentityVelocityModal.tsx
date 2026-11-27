import React, { useState } from 'react';
import { 
  ShieldAlert, 
  X, 
  Activity, 
  AlertTriangle, 
  CheckCircle2, 
  Send, 
  Hash, 
  Laptop, 
  Globe, 
  Clock, 
  RotateCw,
  Bell
} from 'lucide-react';
import { IdentityVelocityEngine, VelocityCheckResult, VelocityAccessLog } from '../services/identityVelocityEngine';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  trustId: string;
}

export const IdentityVelocityModal: React.FC<Props> = ({
  isOpen,
  onClose,
  trustId
}) => {
  const [ssn, setSsn] = useState('987-65-4321');
  const [dob, setDob] = useState('1972-04-14');
  const [accountId, setAccountId] = useState('acc-beverly-hills-trust-12');
  const [firmId, setFirmId] = useState('firm-beverly-hills-wealth');
  const [ipAddress, setIpAddress] = useState('203.0.113.195');
  const [deviceFingerprint, setDeviceFingerprint] = useState('macOS_Safari_M3_UUID_9921');
  const [action, setAction] = useState('TRUST_EXECUTION_SEAL');
  
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluationResult, setEvaluationResult] = useState<VelocityCheckResult | null>(null);
  const [accessLogs, setAccessLogs] = useState<VelocityAccessLog[]>(IdentityVelocityEngine.getHistory());

  if (!isOpen) return null;

  const handleRunEvaluation = async (overrideParams?: Partial<Parameters<typeof IdentityVelocityEngine.evaluateIdentityUse>[0]>) => {
    setIsEvaluating(true);
    try {
      const params = {
        ssn: overrideParams?.ssn ?? ssn,
        dob: overrideParams?.dob ?? dob,
        accountId: overrideParams?.accountId ?? accountId,
        firmId: overrideParams?.firmId ?? firmId,
        ipAddress: overrideParams?.ipAddress ?? ipAddress,
        deviceFingerprint: overrideParams?.deviceFingerprint ?? deviceFingerprint,
        action: overrideParams?.action ?? action,
        trustId
      };

      const result = await IdentityVelocityEngine.evaluateIdentityUse(params);
      setEvaluationResult(result);
      setAccessLogs(IdentityVelocityEngine.getHistory());
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleSimulateAttack = async () => {
    // Generate rapid cross-firm, cross-device requests to trigger critical velocity threshold
    setIsEvaluating(true);
    try {
      // 1st request from new firm
      await IdentityVelocityEngine.evaluateIdentityUse({
        ssn,
        dob,
        accountId: 'acc-suspicious-rapid-firm',
        firmId: 'firm-offshore-unverified-llc',
        ipAddress: '198.51.100.88',
        deviceFingerprint: 'Linux_Headless_Bot_UUID_1102',
        action: 'SCHEDULE_A_ASSET_DRAIN',
        trustId
      });

      // 2nd request from another IP
      const result = await IdentityVelocityEngine.evaluateIdentityUse({
        ssn,
        dob,
        accountId: 'acc-unauthorized-proxy-99',
        firmId: 'firm-another-rogue-entity',
        ipAddress: '185.220.101.4',
        deviceFingerprint: 'Tor_Exit_Node_Browser_4492',
        action: 'EXECUTE_SEAL_OVERRIDE',
        trustId
      });

      setEvaluationResult(result);
      setAccessLogs(IdentityVelocityEngine.getHistory());
    } finally {
      setIsEvaluating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-100">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-white">Cross-Tenant Identity Resolution &amp; Velocity Engine</h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">
                  HMAC-SHA-256 SALT
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Monitors cross-firm identity collisions, rapid creation bursts, and synthetic identity fraud
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action Controls & Fast Scenarios */}
        <div className="px-6 py-3 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleRunEvaluation()}
              disabled={isEvaluating}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-medium shadow transition-all disabled:opacity-50"
            >
              {isEvaluating ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
              <span>Evaluate Current Identity</span>
            </button>

            <button
              onClick={handleSimulateAttack}
              disabled={isEvaluating}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-medium shadow transition-all disabled:opacity-50"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Simulate Velocity Anomaly (Triggers Slack Alert)</span>
            </button>
          </div>

          <div className="text-[11px] font-mono text-slate-400">
            Total Access Logs: <span className="text-amber-400 font-bold">{accessLogs.length}</span>
          </div>
        </div>

        {/* Modal Body */}
        <div className="grid grid-cols-1 md:grid-cols-12 flex-1 overflow-hidden divide-y md:divide-y-0 md:divide-x divide-slate-800">
          
          {/* Left Form: Identity Parameters */}
          <div className="md:col-span-5 p-5 overflow-y-auto space-y-4 bg-slate-950/40 text-xs">
            <div className="text-[11px] font-mono uppercase text-slate-400 tracking-wider">
              Identity Input (Peppered Salt)
            </div>

            <div className="space-y-3 font-mono">
              <div>
                <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1">
                  Social Security Number (SSN)
                </label>
                <input
                  type="text"
                  value={ssn}
                  onChange={(e) => setSsn(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-200"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1">
                  Date of Birth (DOB)
                </label>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-200"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1">
                  Requesting Tenant Account ID
                </label>
                <input
                  type="text"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-200"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1">
                  Requesting Firm ID (B2B Context)
                </label>
                <input
                  type="text"
                  value={firmId}
                  onChange={(e) => setFirmId(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-200"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1">
                  Origin IP Address
                </label>
                <input
                  type="text"
                  value={ipAddress}
                  onChange={(e) => setIpAddress(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-200"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1">
                  Client Hardware / Device Fingerprint
                </label>
                <input
                  type="text"
                  value={deviceFingerprint}
                  onChange={(e) => setDeviceFingerprint(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-200 text-[11px]"
                />
              </div>
            </div>

            <div className="p-3 bg-slate-800/40 rounded-lg border border-slate-700/60 text-[11px] text-slate-400 leading-relaxed">
              <span className="text-amber-400 font-semibold block mb-0.5">Non-Reversible Anonymization:</span>
              Raw SSN and DOB never cross tenant boundaries unencrypted. The engine generates an HMAC-SHA-256 fingerprint salted with a master key to detect duplicate fraud without exposing PII.
            </div>
          </div>

          {/* Right Column: Velocity Results & Slack Simulation */}
          <div className="md:col-span-7 p-5 overflow-y-auto space-y-4 bg-slate-900">
            {evaluationResult ? (
              <div className="space-y-4">
                
                {/* Result Status Banner */}
                <div className={`p-4 rounded-xl border flex items-start justify-between ${
                  evaluationResult.riskLevel === 'CRITICAL'
                    ? 'bg-rose-500/10 border-rose-500/40 text-rose-200'
                    : evaluationResult.riskLevel === 'HIGH' || evaluationResult.riskLevel === 'MEDIUM'
                    ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                    : 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                }`}>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm">
                        {evaluationResult.riskLevel === 'CRITICAL' ? 'EXECUTION HALTED: CRITICAL RISK' : 'IDENTITY VERIFIED: PROCEED'}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-black/40">
                        {evaluationResult.riskLevel} RISK ({evaluationResult.score}/100)
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-300 mt-1 truncate max-w-sm">
                      Fingerprint: {evaluationResult.fingerprint.substring(0, 32)}...
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-2xl font-bold font-mono">
                      {evaluationResult.score}
                    </span>
                    <span className="text-[10px] text-slate-400 block">Risk Score</span>
                  </div>
                </div>

                {/* Anomaly Breakdown */}
                {evaluationResult.anomalyReasons.length > 0 && (
                  <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                    <div className="text-xs font-semibold text-rose-400 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Detected Anomalies:</span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      {evaluationResult.anomalyReasons.map((reason, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-rose-400 font-bold">•</span>
                          <span>{reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Simulated Slack Block Kit Alert Preview */}
                {evaluationResult.simulatedSlackAlert && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
                      <span className="flex items-center gap-1.5 text-rose-400">
                        <Bell className="w-3.5 h-3.5" />
                        Simulated Webhook Dispatch: #fiduciary-security-alerts
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">Slack Block Kit JSON</span>
                    </div>

                    <div className="bg-[#1a1d21] border border-slate-700/80 rounded-xl p-4 text-xs font-sans text-slate-200 space-y-3 shadow-lg">
                      <div className="flex items-center gap-2 border-b border-slate-700 pb-2">
                        <div className="w-5 h-5 rounded bg-rose-600 flex items-center justify-center text-white text-[10px] font-bold">
                          !
                        </div>
                        <span className="font-bold text-white text-xs">Fiduciary Sentinel Bot</span>
                        <span className="text-[10px] text-slate-400">APP • Just now</span>
                      </div>

                      <div className="font-bold text-sm text-red-400">
                        🚨 CRITICAL FIDUCIARY SECURITY INTERCEPTION
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-900/60 p-2.5 rounded border border-slate-800 font-mono">
                        <div>
                          <span className="text-slate-400 block text-[9px] uppercase">Incident Type</span>
                          <span>Cross-Tenant Identity Velocity Breach</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[9px] uppercase">Calculated Risk Score</span>
                          <span className="text-rose-400 font-bold">{evaluationResult.score} / 100</span>
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-300">
                        <b>System Resolution:</b> Fiduciary document compilation and digital sealing halted. Mandatory biometric step-up authentication dispatched to account holder.
                      </div>
                    </div>
                  </div>
                )}

              </div>
            ) : (
              <div className="py-12 text-center text-slate-500 space-y-2">
                <Activity className="w-8 h-8 mx-auto text-slate-600" />
                <p className="text-xs">Click "Evaluate Current Identity" or "Simulate Velocity Anomaly" to test.</p>
              </div>
            )}

            {/* Historical Access Logs Table */}
            <div className="pt-2">
              <div className="text-xs font-semibold text-slate-300 mb-2 flex items-center justify-between">
                <span>Recent Cross-Tenant Audit Logs</span>
                <span className="text-[10px] font-mono text-slate-500">{accessLogs.length} logged entries</span>
              </div>

              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950">
                <table className="w-full text-left font-mono text-[10px]">
                  <thead className="bg-slate-900 border-b border-slate-800 text-slate-400 sticky top-0">
                    <tr>
                      <th className="p-2">Timestamp</th>
                      <th className="p-2">Tenant Account</th>
                      <th className="p-2">IP</th>
                      <th className="p-2">Action</th>
                      <th className="p-2 text-right">Risk</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-slate-300">
                    {accessLogs.slice(-6).reverse().map(log => (
                      <tr key={log.id} className="hover:bg-slate-900/40">
                        <td className="p-2 text-slate-500">{new Date(log.createdAt).toLocaleTimeString()}</td>
                        <td className="p-2 text-amber-300 truncate max-w-[120px]">{log.requestingAccountId}</td>
                        <td className="p-2 text-slate-400">{log.ipAddress}</td>
                        <td className="p-2">{log.actionAttempted}</td>
                        <td className={`p-2 text-right font-bold ${
                          log.riskScore >= 70 ? 'text-rose-400' : log.riskScore > 0 ? 'text-amber-400' : 'text-emerald-400'
                        }`}>
                          {log.riskScore}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-950 flex items-center justify-between text-xs text-slate-400">
          <span className="font-mono text-[11px] text-slate-500">Security Architecture: Zero-Knowledge Tenant Isolation</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg font-medium transition-colors"
          >
            Close Monitor
          </button>
        </div>

      </div>
    </div>
  );
};
