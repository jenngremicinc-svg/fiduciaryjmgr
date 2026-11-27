import React from 'react';
import { Tenant, RolePermission } from '../types';
import { Building2, Shield, Users, Database, CheckCircle2 } from 'lucide-react';

interface TenantsViewProps {
  tenants: Tenant[];
  currentTenantId: string;
  setCurrentTenantId: (id: string) => void;
  roles: RolePermission[];
}

export const TenantsView: React.FC<TenantsViewProps> = ({
  tenants,
  currentTenantId,
  setCurrentTenantId,
  roles
}) => {
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800 shadow-xl">
        <div className="flex items-center space-x-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-1">
          <Building2 className="h-4 w-4" />
          <span>Tenant Isolation & RBAC (FND-01 / FND-02)</span>
        </div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Tenants & Role-Based Access Control</h1>
        <p className="text-slate-400 text-sm mt-1">
          Multi-tenant isolation boundaries, PostgreSQL Row-Level Security (RLS) policies, and granular administrative privileges.
        </p>
      </div>

      {/* Tenants Grid */}
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-white">Registered Tenants</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {tenants.map(tenant => {
            const isSelected = tenant.id === currentTenantId;
            return (
              <div
                key={tenant.id}
                onClick={() => setCurrentTenantId(tenant.id)}
                className={`p-5 rounded-xl border transition-all cursor-pointer shadow-lg flex flex-col justify-between ${
                  isSelected
                    ? 'bg-cyan-950/20 border-cyan-500/50 shadow-cyan-500/10'
                    : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-cyan-400 font-semibold">
                      {tenant.code}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center space-x-1">
                      <CheckCircle2 className="h-3 w-3" />
                      <span className="capitalize">{tenant.status}</span>
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-white">{tenant.name}</h3>
                  <div className="text-xs text-slate-400 mt-2 space-y-1">
                    <div>Region: <span className="text-slate-200">{tenant.region}</span></div>
                    <div>Schema Version: <span className="text-slate-200 font-mono">{tenant.schemaVersion}</span></div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                  <span className="text-slate-500">PostgreSQL RLS Enforced</span>
                  <span className={isSelected ? 'text-cyan-400 font-bold' : 'text-slate-400'}>
                    {isSelected ? 'Active Context' : 'Switch Context'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* RBAC Roles Matrix */}
      <div className="space-y-4 pt-4">
        <h2 className="text-lg font-bold text-white">Role-Based Access Control (RBAC)</h2>
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-800/80 border-b border-slate-700 text-xs uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4">Role Name</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Permissions</th>
                  <th className="py-3 px-4 text-center">Assigned Users</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-sm">
                {roles.map((r, idx) => (
                  <tr key={idx} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-white flex items-center space-x-2">
                      <Shield className="h-4 w-4 text-cyan-400" />
                      <span>{r.role}</span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-300 text-xs max-w-md">{r.description}</td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1">
                        {r.permissions.map((p, i) => (
                          <span key={i} className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700">
                            {p}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center font-bold text-slate-200">
                      {r.userCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
