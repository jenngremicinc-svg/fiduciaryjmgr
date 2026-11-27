export class ShardRoutingMiddleware {
  public static readonly TOTAL_SHARDS = 3;

  /**
   * Resolves the target shard index (1, 2, or 3) using a consistent hashing algorithm over the Tenant ID
   */
  public static resolveShardIndex(tenantId: string): number {
    let hash = 0;
    for (let i = 0; i < tenantId.length; i++) {
      hash = (hash << 5) - hash + tenantId.charCodeAt(i);
      hash |= 0; // Convert to 32bit integer
    }
    const positiveHash = Math.abs(hash);
    return (positiveHash % this.TOTAL_SHARDS) + 1;
  }

  /**
   * Returns metadata about the sharded partition
   */
  public static getShardMetadata(tenantId: string) {
    const shardIndex = this.resolveShardIndex(tenantId);
    const ranges = [
      { shard: 1, range: 'Firm Hash [00-33]', host: 'aurora-shard-01.internal:5432', entityPartition: 'Trusts / Entities (A-H)' },
      { shard: 2, range: 'Firm Hash [34-66]', host: 'aurora-shard-02.internal:5432', entityPartition: 'Trusts / Entities (I-P)' },
      { shard: 3, range: 'Firm Hash [67-99]', host: 'aurora-shard-03.internal:5432', entityPartition: 'Trusts / Entities (Q-Z)' }
    ];

    const target = ranges[shardIndex - 1];

    return {
      tenantId,
      shardIndex,
      shardIdentifier: `DATABASE_SHARD_0${shardIndex}`,
      clusterHost: target.host,
      range: target.range,
      entityPartition: target.entityPartition,
      connectionLimit: 40,
      queryLatencyTarget: '< 50ms'
    };
  }
}
