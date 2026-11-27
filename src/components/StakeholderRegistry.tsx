/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * FND-11 Stakeholder Registry & Identity Management Component
 * File: src/components/StakeholderRegistry.tsx
 */

import React, { useState } from 'react';
import { Users, Shield, CheckCircle2, AlertTriangle, Plus, Search } from 'lucide-react';

export type StakeholderClassification = 
  | 'TRUSTEE'
  | 'FIDUCIARY'
  | 'BENEFICIARY'
  | 'SETTLOR'
  | 'PROTECTOR'
  | 'AUTHORIZED_AGENT'
  | 'CUSTODIAN'
  | 'ADVISOR';

interface StakeholderRecord {
  id: string;
  name: string;
  classification: StakeholderClassification;
  verificationStatus: 'verified' | 'pending' | 'failed';
  relationshipStatus: 'active' | 'pending' | 'suspended' | 'closed';
  effectiveFrom: string;
  effectiveTo?: string;
  riskStatus: 'normal' | 'review_required' | 'restricted';
}

export const StakeholderRegistry: React.FC = () => {
  const [stakeholders, setStakeholders] = useState<StakeholderRecord[]>([
    {
      id: 'stk_01',
      name: 'Sarah Chen',
      classification: 'TRUSTEE',
      verificationStatus: 'verified',
      relationshipStatus: 'active',
      effectiveFrom: '2025-01-15',
      riskStatus: 'normal'
    },
    {
      id: 'stk_02',
      name: 'Eleanor Vance',
      classification: 'BENEFICIARY',
      verificationStatus: 'verified',
      relationshipStatus: 'active',
      effectiveFrom: '2025-01-15',
      riskStatus: 'normal'
    },
    {
      id: 'stk_03',
      name: 'Marcus Vance',
      classification: 'PROTECTOR',
      verificationStatus: 'verified',
      relationshipStatus: 'active',
      effectiveFrom: '2025-02-01',
      riskStatus: 'normal'
    },
    {
      id: 'stk_04',
      name: 'Autonomous Agent Swarm Controller #4',
      classification: 'AUTHORIZED_AGENT',
      verificationStatus: 'verified',
      relationshipStatus: 'active',
      effectiveFrom: '2025-03-01',
      riskStatus: 'normal'
    }
  ]);

  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');

  const filteredStakeholders = stakeholders.filter(stk => {
    const matchesSearch = stk.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRole = roleFilter === 'ALL' || stk.classification === roleFilter;
    return matchesSearch && matchesRole;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800 shadow-xl flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <Users className="h-4 w-4" />
            <span>FND-11 Stakeholder Registry & Rights Management</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Stakeholder & Identity Registry</h1>
          <p className="text-slate-400 text-sm mt-1">
            Manage stakeholders, instrument-scoped roles, identity verification, and effective relationship dates under FND-11 standards.
          </p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          {['ALL', 'TRUSTEE', 'BENEFICIARY', 'PROTECTOR', 'AUTHORIZED_AGENT'].map(role => (
            <button
              key={role}
              onClick={() => setRoleFilter(role)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all cursor-pointer ${
                roleFilter === role
                  ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-white bg-slate-800/40'
              }`}
            >
              {role.replace('_', ' ')}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search stakeholders..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-9 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>
      </div>

      {/* Stakeholders Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-800/80 border-b border-slate-700 text-xs uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4">Stakeholder Name</th>
                <th className="py-3 px-4">Classification / Role</th>
                <th className="py-3 px-4 text-center">Identity Verification</th>
                <th className="py-3 px-4 text-center">Relationship Status</th>
                <th className="py-3 px-4">Effective Dates</th>
                <th className="py-3 px-4 text-center">Risk Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-sm">
              {filteredStakeholders.map(stk => (
                <tr key={stk.id} className="hover:bg-slate-800/40 transition-colors">
                  <td className="py-3.5 px-4 font-bold text-white flex items-center space-x-2">
                    <Shield className="h-4 w-4 text-cyan-400" />
                    <span>{stk.name}</span>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-cyan-300">{stk.classification}</td>
                  <td className="py-3.5 px-4 text-center">
                    <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                      <CheckCircle2 className="h-3 w-3" />
                      <span>{stk.verificationStatus}</span>
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-center">
                    <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
                      <span>{stk.relationshipStatus}</span>
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-xs font-mono text-slate-300">
                    From: {stk.effectiveFrom} {stk.effectiveTo ? `to ${stk.effectiveTo}` : '(Ongoing)'}
                  </td>
                  <td className="py-3.5 px-4 text-center">
                    <span className="text-xs font-semibold uppercase text-emerald-400">
                      {stk.riskStatus}
                    </span>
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
