export interface LatencySample {
  method: string;
  route: string;
  statusCode: number;
  tenantType: 'B2B_FIRM' | 'B2C_CONSUMER';
  durationMs: number;
  timestamp: string;
}

export class PerformanceMonitor {
  private static latencySamples: LatencySample[] = [
    { method: 'POST', route: '/trusts/assemble', statusCode: 200, tenantType: 'B2B_FIRM', durationMs: 24.3, timestamp: new Date(Date.now() - 1000 * 60 * 5).toISOString() },
    { method: 'POST', route: '/trusts/validate', statusCode: 200, tenantType: 'B2C_CONSUMER', durationMs: 12.8, timestamp: new Date(Date.now() - 1000 * 60 * 4).toISOString() },
    { method: 'POST', route: '/portfolio/optimize-lots', statusCode: 200, tenantType: 'B2B_FIRM', durationMs: 4.1, timestamp: new Date(Date.now() - 1000 * 60 * 3).toISOString() },
    { method: 'POST', route: '/tax/wash-sale-audit', statusCode: 200, tenantType: 'B2B_FIRM', durationMs: 8.6, timestamp: new Date(Date.now() - 1000 * 60 * 2).toISOString() },
    { method: 'GET', route: '/portfolio/holdings', statusCode: 200, tenantType: 'B2C_CONSUMER', durationMs: 16.2, timestamp: new Date(Date.now() - 1000 * 60 * 1).toISOString() }
  ];

  public static readonly BUCKETS = [10, 30, 50, 100, 200, 500]; // 50ms performance ceiling
  public static dbPoolActiveConnections = 14;
  public static dbPoolMaxConnections = 50;

  /**
   * Records a latency metric observation
   */
  public static recordLatency(sample: Omit<LatencySample, 'timestamp'>): void {
    this.latencySamples.push({
      ...sample,
      timestamp: new Date().toISOString()
    });
    if (this.latencySamples.length > 100) {
      this.latencySamples.shift();
    }
  }

  /**
   * Returns summary metrics for dashboard display
   */
  public static getDashboardMetrics() {
    const totalRequests = this.latencySamples.length;
    const avgLatency = totalRequests > 0
      ? Math.round((this.latencySamples.reduce((sum, s) => sum + s.durationMs, 0) / totalRequests) * 10) / 10
      : 0;
    const maxLatency = totalRequests > 0
      ? Math.round(Math.max(...this.latencySamples.map(s => s.durationMs)) * 10) / 10
      : 0;
    const p95Latency = totalRequests > 0
      ? Math.round(this.latencySamples.map(s => s.durationMs).sort((a, b) => a - b)[Math.floor(totalRequests * 0.95)] * 10) / 10
      : 0;
    const under50msCompliance = totalRequests > 0
      ? Math.round((this.latencySamples.filter(s => s.durationMs <= 50).length / totalRequests) * 100)
      : 100;

    return {
      totalRequests,
      avgLatency,
      maxLatency,
      p95Latency,
      under50msCompliance,
      activeConnections: this.dbPoolActiveConnections,
      maxConnections: this.dbPoolMaxConnections,
      samples: [...this.latencySamples]
    };
  }

  /**
   * Generates standard Prometheus text-based scrape format on /metrics
   */
  public static generatePrometheusMetricsText(): string {
    const metrics = this.getDashboardMetrics();
    return `# HELP fiduciary_api_latency_ms Total execution time of core fiduciary endpoints in milliseconds
# TYPE fiduciary_api_latency_ms histogram
fiduciary_api_latency_ms_bucket{le="10"} ${this.latencySamples.filter(s => s.durationMs <= 10).length}
fiduciary_api_latency_ms_bucket{le="30"} ${this.latencySamples.filter(s => s.durationMs <= 30).length}
fiduciary_api_latency_ms_bucket{le="50"} ${this.latencySamples.filter(s => s.durationMs <= 50).length}
fiduciary_api_latency_ms_bucket{le="100"} ${this.latencySamples.filter(s => s.durationMs <= 100).length}
fiduciary_api_latency_ms_bucket{le="200"} ${this.latencySamples.filter(s => s.durationMs <= 200).length}
fiduciary_api_latency_ms_bucket{le="500"} ${this.latencySamples.filter(s => s.durationMs <= 500).length}
fiduciary_api_latency_ms_bucket{le="+Inf"} ${this.latencySamples.length}
fiduciary_api_latency_ms_sum ${this.latencySamples.reduce((sum, s) => sum + s.durationMs, 0).toFixed(2)}
fiduciary_api_latency_ms_count ${this.latencySamples.length}

# HELP fiduciary_db_pool_active_connections Total open connections to the AWS RDS Proxy subsystem
# TYPE fiduciary_db_pool_active_connections gauge
fiduciary_db_pool_active_connections ${this.dbPoolActiveConnections}

# HELP fiduciary_tax_lot_clearing_compliance_percent Percentage of transactions clearing under 50ms
# TYPE fiduciary_tax_lot_clearing_compliance_percent gauge
fiduciary_tax_lot_clearing_compliance_percent ${metrics.under50msCompliance}
`;
  }
}
