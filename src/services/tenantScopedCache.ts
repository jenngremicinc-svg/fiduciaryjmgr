/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Tenant-Scoped Cache Engine (TEN-10)
 * Guarantees strict multi-tenant cache isolation using partitioned keys
 * in the canonical format: `tenant:${tenantId}:${resource}:${key}`.
 * Provides fine-grained invalidation per key, per resource, and per tenant.
 */

import { assertValidTenantId } from '../db/tenantMembershipRepository.ts';

export interface CacheEntry<T> {
  value: T;
  expiresAt: number | null;
}

export class TenantScopedCache<T = unknown> {
  private readonly store = new Map<string, CacheEntry<T>>();

  public static buildKey(tenantId: string, resource: string, key: string): string {
    const validTenant = assertValidTenantId(tenantId);
    const cleanResource = (resource || '').trim();
    const cleanKey = (key || '').trim();

    if (!cleanResource || !/^[a-zA-Z0-9_.-]{1,64}$/.test(cleanResource)) {
      throw new Error(`Invalid cache resource name: "${resource}"`);
    }
    if (!cleanKey || cleanKey.length > 256) {
      throw new Error(`Invalid cache key: "${key}"`);
    }

    return `tenant:${validTenant}:${cleanResource}:${cleanKey}`;
  }

  public get(tenantId: string, resource: string, key: string): T | undefined {
    const cacheKey = TenantScopedCache.buildKey(tenantId, resource, key);
    const entry = this.store.get(cacheKey);
    if (!entry) return undefined;

    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.store.delete(cacheKey);
      return undefined;
    }

    return entry.value;
  }

  public set(
    tenantId: string,
    resource: string,
    key: string,
    value: T,
    ttlMs?: number
  ): void {
    const cacheKey = TenantScopedCache.buildKey(tenantId, resource, key);
    const expiresAt = typeof ttlMs === 'number' && ttlMs > 0 ? Date.now() + ttlMs : null;
    this.store.set(cacheKey, { value, expiresAt });
  }

  public has(tenantId: string, resource: string, key: string): boolean {
    return this.get(tenantId, resource, key) !== undefined;
  }

  public delete(tenantId: string, resource: string, key: string): boolean {
    const cacheKey = TenantScopedCache.buildKey(tenantId, resource, key);
    return this.store.delete(cacheKey);
  }

  /**
   * Invalidates all cached entries for a given resource under a specific tenant.
   * Does NOT affect any other tenant or any other resource.
   */
  public invalidateResource(tenantId: string, resource: string): number {
    const validTenant = assertValidTenantId(tenantId);
    const prefix = `tenant:${validTenant}:${resource}:`;
    let removed = 0;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        removed++;
      }
    }
    return removed;
  }

  /**
   * Invalidates all cached entries for a given tenant.
   * Guarantees other tenants remain completely untouched.
   */
  public invalidateTenant(tenantId: string): number {
    const validTenant = assertValidTenantId(tenantId);
    const prefix = `tenant:${validTenant}:`;
    let removed = 0;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        removed++;
      }
    }
    return removed;
  }

  public clearAll(): void {
    this.store.clear();
  }

  public size(): number {
    return this.store.size;
  }
}

export const defaultTenantCache = new TenantScopedCache();
