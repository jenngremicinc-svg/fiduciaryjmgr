/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * FND-12 Risk Management Dashboard Component
 * File: src/components/RiskManagementDashboard.tsx
 */

import React, { useState } from 'react';
import { ShieldAlert, AlertTriangle, ShieldCheck, Lock, RefreshCw, CheckCircle2, Activity } from 'lucide-react';

export type RiskSeverity = 'SEV-1' | 'SEV-2' | 'SEV-3' | 'SEV-4';

interface RiskAlert {
  id: string;
  domain: string;
  title: string;
  severity: RiskSeverity;
  status: 'ACTIVE' | 'CONTAINED' | 'RESOLVED';
  detectedAt: string;
  remediationAction: string;
}

export const RiskManagementDashboard: React.FC = () => {
  const [alerts, setAlerts] = useState<RiskAlert[]>([
    {
      id: 'risk_01',
      domain: 'PAYMENT_RISK',
      title: 'Duplicate Outbound Payment Instruction Detected (Idem Collision)',
      severity: 'SEV-2',
      status: 'CONTAINED',
      detectedAt: '2026-11-27T09:15:00Z',
      remediationAction: 'Automatic Idempotency Lock Enforced'
    },
    {
      id: 'risk_02',
      domain: 'IDENTITY_RISK',
      title: 'Suspicious IP Geolocation Shift for Agent Swarm Controller',
      severity: 'SEV-3',
      status: 'ACTIVE',
      detectedAt: '2026-11-27T10:02:00Z',
      remediationAction: 'Step-up Authentication Required'
    },
    {
      id: 'risk_03',
      domain: 'EVIDENCE_RISK',
      title: 'Audit Hash Chain Integrity Check Passed (Routine Verification)',
      severity: 'SEV-4',
      status: 'RESOLVED',
      detectedAt: '2026-11-27T08:00:00Z',
      remediationAction: 'Verified Unbroken SHA-256 Chaining'
    }
  ]);

  const [selectedSeverity, setSelectedSeverity] = useState<string>('ALL');

  const filteredAlerts = alerts.filter(alert => {
    if (selectedSeverity === 'ALL') return true;
    return alert.severity === selectedSeverity;
  });

  const handleContain = (id: string) => {
    setAlerts(prev => prev.map(a => a.id === id ? { ...a, status: 'CONTAINED', remediationAction: 'Authorized Containment Enforced' } : a));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800 shadow-xl flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <ShieldAlert className="h-4 w-4" />
            <span>FND-12 Risk Management & Incident Response</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Risk Management Dashboard</h1>
          <p className="text-slate-400 text-sm mt-1">
            Monitor real-time risk signals, compliance screening results, fraud detection alerts, and security containment controls.
          </p>
        </div>
      </div>

      {/* Severity Filter Tabs */}
      <div className="flex flex-wrap gap-2 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
        {['ALL', 'SEV-1', 'SEV-2', 'SEV-3', 'SEV-4'].map(sev => (
          <button
            key={sev}
            onClick={() => setSelectedSeverity(sev)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all cursor-pointer ${
              selectedSeverity === sev
                ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                : 'text-slate-400 hover:text-white bg-slate-800/40'
            }`}
          >
            {sev}
          </button>
        ))}
      </div>

      {/* Risk Alerts Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-800/80 border-b border-slate-700 text-xs uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4">Severity</th>
                <th className="py-3 px-4">Risk Domain</th>
                <th className="py-3 px-4">Alert Description</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4">Remediation / Containment</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-sm">
              {filteredAlerts.map(alert => (
                <tr key={alert.id} className="hover:bg-slate-800/40 transition-colors">
                  <td className="py-3.5 px-4 font-mono font-bold">
                    <span className={`px-2 py-1 rounded text-xs ${
                      alert.severity === 'SEV-1' ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' :
                      alert.severity === 'SEV-2' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                      'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                    }`}>
                      {alert.severity}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-300">{alert.domain}</td>
                  <td className="py-3.5 px-4 font-medium text-white">{alert.title}</td>
                  <td className="py-3.5 px-4 text-center">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold uppercase ${
                      alert.status === 'ACTIVE' ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' :
                      alert.status === 'CONTAINED' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                      'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    }`}>
                      {alert.status}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-slate-300 text-xs">{alert.remediationAction}</td>
                  <td className="py-3.5 px-4 text-right">
                    {alert.status === 'ACTIVE' && (
                      <button
                        onClick={() => handleContain(alert.id)}
                        className="px-3 py-1 bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold rounded shadow transition-all cursor-pointer"
                      >
                        Enforce Containment
                      </button>
                    )}
                    {alert.status !== 'ACTIVE' && (
                      <span className="text-xs text-slate-500 font-mono">Secured</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
