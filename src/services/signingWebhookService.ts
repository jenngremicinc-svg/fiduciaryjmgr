/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 Hardened E-Signature Webhook Service
 * Removes hardcoded secrets; enforces constant-time HMAC-SHA256 verification
 * and replay nonce tracking.
 */

import { FiduciaryAuditLogger } from './fiduciaryAuditLogger';

export interface WebhookEventPayload {
  envelopeId: string;
  trustId: string;
  event: 'envelope-sent' | 'recipient-viewed' | 'envelope-signed' | 'envelope-completed';
  timestamp: string;
  recipientEmail: string;
  ipAddress: string;
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export class SigningWebhookService {
  private static runtimeSecret: string | null = null;
  private static seenEventFingerprints: Set<string> = new Set();

  public static setRuntimeSecret(secret: string): void {
    if (!secret || secret.trim().length < 16) {
      throw new Error('E-signature webhook secret must be at least 16 characters.');
    }
    this.runtimeSecret = secret;
  }

  public static resetForTests(): void {
    this.runtimeSecret = null;
    this.seenEventFingerprints.clear();
  }

  private static resolveSecret(secretOverride?: string): string {
    const envSecret =
      typeof process !== 'undefined' && process.env
        ? process.env.ESIGN_WEBHOOK_SECRET
        : undefined;
    const secret = secretOverride || envSecret || this.runtimeSecret;
    if (!secret) {
      throw new Error(
        'ESIGN_WEBHOOK_SECRET is not configured. Refusing unauthenticated e-signature webhook.'
      );
    }
    return secret;
  }

  public static async generateSignature(
    payloadString: string,
    secretOverride?: string
  ): Promise<string> {
    const secret = this.resolveSecret(secretOverride);
    const encoder = new TextEncoder();
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );

    const signature = await crypto.subtle.sign(
      'HMAC',
      cryptoKey,
      encoder.encode(payloadString)
    );

    return Array.from(new Uint8Array(signature))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }

  /**
   * Verifies incoming webhook authenticity via constant-time HMAC-SHA256 comparison.
   */
  public static async verifyWebhook(
    payload: WebhookEventPayload,
    providedSignature: string,
    secretOverride?: string
  ): Promise<boolean> {
    const expectedSignature = await this.generateSignature(
      JSON.stringify(payload),
      secretOverride
    );
    return constantTimeEqualHex(expectedSignature, providedSignature.trim());
  }

  public static async verifyRawWebhook(
    rawBody: string,
    providedSignature: string,
    secretOverride?: string
  ): Promise<boolean> {
    if (!providedSignature || !providedSignature.trim()) {
      return false;
    }
    const expectedSignature = await this.generateSignature(rawBody, secretOverride);
    return constantTimeEqualHex(expectedSignature, providedSignature.trim());
  }

  /**
   * Processes a verified signing event with mandatory HMAC verification and replay deduplication.
   */
  public static async processSigningEvent(
    payload: WebhookEventPayload,
    onExecutionCompleted: (executionDate: string) => Promise<void> | void,
    providedSignature?: string
  ): Promise<{ success: boolean; message: string }> {
    if (!providedSignature || !providedSignature.trim()) {
      throw new Error('E-signature webhook HMAC signature is required.');
    }
    const valid = await this.verifyWebhook(payload, providedSignature);
    if (!valid) {
      throw new Error('E-signature webhook HMAC verification failed.');
    }

    const fingerprint = `${payload.envelopeId}::${payload.event}::${payload.timestamp}`;
    if (this.seenEventFingerprints.has(fingerprint)) {
      throw new Error(`Replay rejected for envelope event ${fingerprint}.`);
    }
    this.seenEventFingerprints.add(fingerprint);

    if (payload.event === 'envelope-signed' || payload.event === 'envelope-completed') {
      const now = new Date().toISOString();
      await onExecutionCompleted(now);

      await FiduciaryAuditLogger.recordLog({
        trustId: payload.trustId,
        actorId: payload.recipientEmail,
        actorName: `Signatory (${payload.recipientEmail})`,
        action: 'SIGNING_COMPLETED',
        ipAddress: payload.ipAddress,
        metadata: {
          envelopeId: payload.envelopeId,
          event: payload.event,
          verifiedHmac: true
        }
      });

      return {
        success: true,
        message: `Fiduciary Document Executed Securely: Envelope ${payload.envelopeId} signed and verified.`
      };
    }

    return {
      success: true,
      message: `Event ${payload.event} acknowledged.`
    };
  }
}
