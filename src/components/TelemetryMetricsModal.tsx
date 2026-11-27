import React, { useState } from 'react';
import { 
  Activity, 
  X, 
  Zap, 
  Database, 
  RotateCw, 
  BarChart2, 
  Terminal, 
  CheckCircle2, 
  AlertTriangle,
  Server
} from 'lucide-react';
import { PerformanceMonitor } from '../metrics/PerformanceMonitor';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export const TelemetryMetricsModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const [metrics, setMetrics] = useState(PerformanceMonitor.getDashboardMetrics());
  const [isSimulating, setIsSimulating] = useState(false);
  const [activeTab, setActiveTab] = useState<'DASHBOARD' | 'PROMETHEUS_RAW' | 'DATADOG_ALERTS'>('DASHBOARD');

  if (!isOpen) return null;

  const handleSimulateLoad = () => {
    setIsSimulating(true);
    setTimeout(() => {
      // Simulate 15 parallel requests
      const endpoints = [
        '/trusts/assemble',
        '/trusts/validate',
        '/portfolio/optimize-lots',
        '/tax/wash-sale-audit',
        '/accounting/ufipa-split'
      ];

      for (let i = 0; i < 15; i++) {
        const ep = endpoints[Math.floor(Math.random() * endpoints.length)];
        const latency = Math.round((Math.random() * 35 + 8) * 10) / 10;
        PerformanceMonitor.recordLatency({
          method: 'POST',
          route: ep,
          statusCode: 200,
          tenantType: i % 2 === 0 ? 'B2B_FIRM' : 'B2C_CONSUMER',
          durationMs: latency
        });
      }

      setMetrics(PerformanceMonitor.getDashboardMetrics());
      setIsSimulating(false);
    }, 400);
  };

  const rawPrometheusText = PerformanceMonitor.generatePrometheusMetricsText();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden text-slate-100">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-violet-500/10 border border-violet-500/30 flex items-center justify-center text-violet-400">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-white">Prometheus &amp; Datadog Telemetry Console</h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  PORT 9090 LIVE
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Real-time API latency monitoring, RDS Proxy pool saturation, and 50ms execution ceiling guards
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

        {/* Subheader Controls */}
        <div className="px-6 py-3 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('DASHBOARD')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all ${
                activeTab === 'DASHBOARD'
                  ? 'bg-violet-600 text-white shadow'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              Metrics Dashboard
            </button>
            <button
              onClick={() => setActiveTab('PROMETHEUS_RAW')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all ${
                activeTab === 'PROMETHEUS_RAW'
                  ? 'bg-violet-600 text-white shadow'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              Prometheus Scrape (/metrics)
            </button>
          </div>

          <button
            onClick={handleSimulateLoad}
            disabled={isSimulating}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-semibold shadow transition-all disabled:opacity-50"
          >
            {isSimulating ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
            <span>Simulate High-Concurrency Load</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {activeTab === 'DASHBOARD' && (
            <div className="space-y-6">
              
              {/* Stat Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                  <span className="text-[10px] font-mono uppercase text-slate-400 block mb-1">Average Latency</span>
                  <div className="text-xl font-bold font-mono text-emerald-400">
                    {metrics.avgLatency} ms
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono">P95: {metrics.p95Latency} ms</span>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                  <span className="text-[10px] font-mono uppercase text-slate-400 block mb-1">50ms Compliance</span>
                  <div className="text-xl font-bold font-mono text-emerald-400">
                    {metrics.under50msCompliance}%
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono">Target: &gt; 95%</span>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                  <span className="text-[10px] font-mono uppercase text-slate-400 block mb-1">RDS Proxy Pool</span>
                  <div className="text-xl font-bold font-mono text-slate-100">
                    {metrics.activeConnections} / {metrics.maxConnections}
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono">28% Saturation</span>
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                  <span className="text-[10px] font-mono uppercase text-slate-400 block mb-1">Recorded Samples</span>
                  <div className="text-xl font-bold font-mono text-amber-400">
                    {metrics.totalRequests}
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono">Max: {metrics.maxLatency} ms</span>
                </div>
              </div>

              {/* Latency Histogram Visualization */}
              <div className="bg-slate-950 p-5 rounded-xl border border-slate-800 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-xs text-slate-200 flex items-center gap-1.5">
                    <BarChart2 className="w-4 h-4 text-violet-400" />
                    <span>fiduciary_api_latency_ms (Execution Speed Buckets)</span>
                  </h4>
                  <span className="text-[10px] font-mono text-amber-400">Strict 50ms SLA Guardrail</span>
                </div>

                <div className="space-y-2 font-mono text-xs">
                  {PerformanceMonitor.BUCKETS.map(bucket => {
                    const count = metrics.samples.filter(s => s.durationMs <= bucket).length;
                    const pct = metrics.totalRequests > 0 ? (count / metrics.totalRequests) * 100 : 0;
                    const isCeiling = bucket === 50;

                    return (
                      <div key={bucket} className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className={`${isCeiling ? 'text-amber-400 font-bold' : 'text-slate-400'}`}>
                            &le; {bucket} ms {isCeiling ? '(SLA Threshold)' : ''}
                          </span>
                          <span className="text-slate-300 font-bold">{count} ({pct.toFixed(1)}%)</span>
                        </div>
                        <div className="w-full bg-slate-900 rounded-full h-2 overflow-hidden border border-slate-800">
                          <div
                            className={`h-full transition-all duration-300 ${
                              bucket <= 50 ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Recent Request Telemetry Log */}
              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-300 block">Recent API Request Interceptions</span>
                <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 font-mono text-[11px]">
                  <table className="w-full text-left">
                    <thead className="bg-slate-900 border-b border-slate-800 text-slate-400 text-[10px] sticky top-0">
                      <tr>
                        <th className="p-2">Route</th>
                        <th className="p-2">Method</th>
                        <th className="p-2">Tenant</th>
                        <th className="p-2 text-right">Latency</th>
                        <th className="p-2 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-slate-300">
                      {metrics.samples.slice(-8).reverse().map((sample, idx) => (
                        <tr key={idx} className="hover:bg-slate-900/40">
                          <td className="p-2 text-amber-300">{sample.route}</td>
                          <td className="p-2 text-slate-400">{sample.method}</td>
                          <td className="p-2 text-slate-400">{sample.tenantType}</td>
                          <td className={`p-2 text-right font-bold ${sample.durationMs <= 50 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {sample.durationMs} ms
                          </td>
                          <td className="p-2 text-right text-emerald-400">{sample.statusCode}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          )}

          {activeTab === 'PROMETHEUS_RAW' && (
            <div className="space-y-2 font-mono text-xs">
              <span className="text-slate-400 text-[11px]">Scrape Output: http://localhost:9090/metrics</span>
              <pre className="p-4 bg-slate-950 border border-slate-800 rounded-xl text-slate-300 overflow-x-auto leading-relaxed text-[11px]">
                {rawPrometheusText}
              </pre>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-950 flex items-center justify-between text-xs text-slate-400">
          <span className="font-mono text-[11px] text-slate-500">Datadog Agent &amp; Prometheus Mesh Connected</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg font-medium transition-colors"
          >
            Close Telemetry
          </button>
        </div>

      </div>
    </div>
  );
};
