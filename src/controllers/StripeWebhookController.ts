/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 Hardened Stripe Webhook Controller
 * Enforces runtime/env secret configuration (no hardcoded literals),
 * constant-time HMAC-SHA256 verification, timestamp window, and replay protection.
 */

import { FiduciaryAuditLogger } from '../services/fiduciaryAuditLogger';

export interface StripeEventPayload {
  id: string;
  type: 'checkout.session.completed' | 'customer.subscription.updated' | 'invoice.paid';
  created?: number;
  data: {
    object: Record<string, any>;
  };
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export class StripeWebhookController {
  private static runtimeSecret: string | null = null;
  private static processedEventIds: Set<string> = new Set();
  private static readonly MAX_EVENT_AGE_SECONDS = 300;

  public static setRuntimeSecret(secret: string): void {
    if (!secret || secret.trim().length < 16) {
      throw new Error('Stripe webhook secret must be at least 16 characters.');
    }
    this.runtimeSecret = secret;
  }

  public static resetForTests(): void {
    this.runtimeSecret = null;
    this.processedEventIds.clear();
  }

  private static resolveSecret(): string {
    const envSecret =
      typeof process !== 'undefined' && process.env
        ? process.env.STRIPE_WEBHOOK_SECRET
        : undefined;
    const secret = envSecret || this.runtimeSecret;
    if (!secret) {
      throw new Error(
        'Stripe webhook secret is not configured. Refusing unauthenticated webhook processing.'
      );
    }
    return secret;
  }

  public static async computeHmacSignature(rawPayload: string, secretOverride?: string): Promise<string> {
    const secret = secretOverride || this.resolveSecret();
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(rawPayload));
    return Array.from(new Uint8Array(sigBuf))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }

  /**
   * Verifies HMAC signature, timestamp tolerance, and replay uniqueness before processing.
   */
  public static async processVerifiedBillingEvent(
    event: StripeEventPayload,
    providedSignature: string
  ): Promise<{
    success: boolean;
    message: string;
    unlockedTrustId?: string;
  }> {
    if (!event || !event.id || !event.type) {
      throw new Error('Malformed Stripe event payload.');
    }

    const secret = this.resolveSecret();
    const rawPayload = JSON.stringify(event);
    const expectedSignature = await this.computeHmacSignature(rawPayload, secret);

    if (!constantTimeEqualHex(expectedSignature, providedSignature.trim())) {
      throw new Error('Stripe webhook signature verification failed.');
    }

    if (typeof event.created === 'number') {
      const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - event.created);
      if (ageSeconds > this.MAX_EVENT_AGE_SECONDS) {
        throw new Error('Stripe webhook event timestamp outside allowed replay window.');
      }
    }

    if (this.processedEventIds.has(event.id)) {
      throw new Error(`Replay rejected: Stripe event ${event.id} has already been processed.`);
    }
    this.processedEventIds.add(event.id);

    return this.dispatchEvent(event);
  }

  public static async processRawVerifiedBillingEvent(
    rawBody: string,
    providedSignature: string
  ): Promise<{
    success: boolean;
    message: string;
    unlockedTrustId?: string;
  }> {
    if (!providedSignature || !providedSignature.trim()) {
      throw new Error('Stripe webhook signature header is required.');
    }
    const secret = this.resolveSecret();

    let signatureToVerify = providedSignature.trim();
    let timestampHeader: string | undefined;

    // Support standard Stripe signature format: t=timestamp,v1=signature,...
    if (signatureToVerify.includes('t=') && signatureToVerify.includes('v1=')) {
      const parts = signatureToVerify.split(',');
      for (const part of parts) {
        const [key, val] = part.split('=');
        if (key?.trim() === 't') timestampHeader = val?.trim();
        if (key?.trim() === 'v1') signatureToVerify = val?.trim() || signatureToVerify;
      }
    }

    const payloadToSign = timestampHeader ? `${timestampHeader}.${rawBody}` : rawBody;
    const expectedSignature = await this.computeHmacSignature(payloadToSign, secret);

    if (!constantTimeEqualHex(expectedSignature, signatureToVerify)) {
      throw new Error('Stripe webhook signature verification failed.');
    }

    const event = JSON.parse(rawBody) as StripeEventPayload;
    if (!event || !event.id || !event.type) {
      throw new Error('Malformed Stripe event payload.');
    }

    const eventTimestamp = timestampHeader ? Number(timestampHeader) : event.created;
    if (typeof eventTimestamp === 'number' && !isNaN(eventTimestamp)) {
      const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - eventTimestamp);
      if (ageSeconds > this.MAX_EVENT_AGE_SECONDS) {
        throw new Error('Stripe webhook event timestamp outside allowed replay window.');
      }
    }

    if (this.processedEventIds.has(event.id)) {
      throw new Error(`Replay rejected: Stripe event ${event.id} has already been processed.`);
    }
    this.processedEventIds.add(event.id);

    return this.dispatchEvent(event);
  }

  /**
   * Compatibility helper for interactive sandbox simulation; requires an explicit
   * verified signature generated via computeHmacSignature.
   */
  public static async processBillingEvent(
    event: StripeEventPayload,
    providedSignature?: string
  ): Promise<{
    success: boolean;
    message: string;
    unlockedTrustId?: string;
  }> {
    if (!providedSignature) {
      throw new Error('Webhook signature header is required.');
    }
    return this.processVerifiedBillingEvent(event, providedSignature);
  }

  private static async dispatchEvent(event: StripeEventPayload): Promise<{
    success: boolean;
    message: string;
    unlockedTrustId?: string;
  }> {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        const tenantType = session.metadata?.tenantType || 'B2C_CONSUMER';
        const unlockedTrustId = session.metadata?.trustId || 'trust-sterling-01';

        await FiduciaryAuditLogger.logEvent({
          trustId: unlockedTrustId,
          action: 'SIGNING_COMPLETED',
          performedBy: 'StripeWebhookController',
          pillar: 'WORKFLOW',
          details: `Stripe settlement verified via HMAC-SHA256. Session ID: ${session.id || 'unassigned'}. Tenant: ${tenantType}.`,
          ipAddress: '54.187.174.169'
        });

        return {
          success: true,
          message: `Verified settlement for ${tenantType}. Trust Package unlocked: ${unlockedTrustId}`,
          unlockedTrustId
        };
      }

      case 'customer.subscription.updated': {
        const subscription = event.data.object;
        const customerId = subscription.customer || 'unknown_customer';
        const status = subscription.status?.toUpperCase() || 'ACTIVE';

        await FiduciaryAuditLogger.logEvent({
          trustId: 'firm-wide-metered-billing',
          action: 'CLAUSE_OVERRIDDEN',
          performedBy: 'StripeWebhookController',
          pillar: 'WORKFLOW',
          details: `B2B subscription adjusted for Customer ${customerId}. Status: ${status}.`,
          ipAddress: '54.187.174.169'
        });

        return {
          success: true,
          message: `B2B subscription updated cleanly: Customer ${customerId} (${status})`
        };
      }

      default:
        return {
          success: true,
          message: `Verified webhook event ${event.type} acknowledged.`
        };
    }
  }
}
