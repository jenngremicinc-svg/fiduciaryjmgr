/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 P0 Security, AuthN/Revocation, AuthZ, RBAC, and Raw-Body Webhook Integration Tests
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { createServerApp } from '../server.ts';
import { hasAllowedFiduciaryRole, type TokenVerifier } from '../src/middleware/auth.ts';
import { roleHasPermission } from '../src/services/authorizationService.ts';
import { StripeWebhookController } from '../src/controllers/StripeWebhookController.ts';
import { SigningWebhookService } from '../src/services/signingWebhookService.ts';
import { IdentityVelocityEngine } from '../src/services/identityVelocityEngine.ts';

async function withTestServer(
  run: (baseUrl: string) => Promise<void>,
  tokenVerifier?: TokenVerifier
) {
  const app = await createServerApp({
    includeVite: false,
    tokenVerifier,
  });

  const server = http.createServer(app);
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close(err => (err ? reject(err) : resolve()));
    });
  }
}

test('P0 HTTP AuthN/AuthZ: protected endpoints fail closed on missing, invalid, revoked, and unverified Firebase tokens', async () => {
  let sawCheckRevokedTrue = false;

  const strictVerifier: TokenVerifier = async (token, checkRevoked): Promise<DecodedIdToken> => {
    if (checkRevoked === true) {
      sawCheckRevokedTrue = true;
    }
    if (token === 'revoked-session-token') {
      const err = new Error('Firebase ID token has been revoked.') as Error & { code?: string };
      err.code = 'auth/id-token-revoked';
      throw err;
    }
    if (token === 'unverified-email-token') {
      return {
        uid: 'usr-unverified',
        email: 'unverified@example.test',
        email_verified: false,
        aud: 'test',
        auth_time: 0,
        exp: Math.floor(Date.now() / 1000) + 3600,
        firebase: { identities: {}, sign_in_provider: 'google.com' },
        iat: 0,
        iss: 'https://securetoken.google.com/test',
        sub: 'usr-unverified',
      };
    }
    throw new Error('Invalid token');
  };

  await withTestServer(async baseUrl => {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok' });

    const protectedRoutes = [
      ['GET', '/api/me'],
      ['POST', '/api/auth/bootstrap-admin'],
      ['POST', '/api/auth/roles'],
      ['POST', '/api/auth/users/status'],
      ['GET', '/api/auth/roles/audit'],
      ['GET', '/api/retention-registry'],
      ['POST', '/api/retention-registry'],
      ['GET', '/api/ledger/accounts'],
      ['POST', '/api/ledger/accounts'],
      ['GET', '/api/ledger/entries'],
      ['GET', '/api/ledger/entries/1'],
      ['POST', '/api/ledger/entries'],
      ['POST', '/api/ledger/entries/1/approve'],
      ['POST', '/api/ledger/entries/1/reverse'],
      ['GET', '/api/audit/logs'],
      ['GET', '/api/audit/verify'],
    ] as const;

    for (const [method, route] of protectedRoutes) {
      const res = await fetch(`${baseUrl}${route}`, { method });
      assert.equal(res.status, 401, `${method} ${route} must reject missing token with 401`);
    }

    const revokedRes = await fetch(`${baseUrl}/api/me`, {
      headers: { Authorization: 'Bearer revoked-session-token' },
    });
    assert.equal(revokedRes.status, 401, 'Revoked token must be rejected with 401');
    assert.equal(sawCheckRevokedTrue, true, 'Middleware must pass checkRevoked=true');

    const invalidRes = await fetch(`${baseUrl}/api/me`, {
      headers: { Authorization: 'Bearer invalid-token' },
    });
    assert.equal(invalidRes.status, 401);

    const unverifiedRes = await fetch(`${baseUrl}/api/me`, {
      headers: { Authorization: 'Bearer unverified-email-token' },
    });
    assert.equal(unverifiedRes.status, 403, 'Unverified email must be blocked with 403');
  }, strictVerifier);
});

test('P0 RBAC: server-side permission matrix enforces strict separation and zero email/claim auto-grants', () => {
  for (const file of ['src/db/users.ts', 'src/db/rolesRepository.ts', 'src/middleware/auth.ts']) {
    const source = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
    assert.equal(
      source.includes('jenngremicinc@gmail.com'),
      false,
      `Hardcoded admin email must never exist in ${file}`
    );
    assert.equal(
      source.includes('resolveDefaultRoleForEmail'),
      false,
      `Email-based role resolution must never exist in ${file}`
    );
  }

  assert.equal(roleHasPermission('AUDITOR_READONLY', 'LEDGER_ENTRY_READ'), true);
  assert.equal(roleHasPermission('AUDITOR_READONLY', 'LEDGER_ENTRY_SUBMIT'), false);
  assert.equal(roleHasPermission('FIDUCIARY_OPERATOR', 'LEDGER_ENTRY_SUBMIT'), true);
  assert.equal(roleHasPermission('FIDUCIARY_OPERATOR', 'LEDGER_ENTRY_APPROVE'), false);
  assert.equal(roleHasPermission('FIDUCIARY_APPROVER', 'LEDGER_ENTRY_APPROVE'), true);
  assert.equal(roleHasPermission('FIDUCIARY_APPROVER', 'LEDGER_ENTRY_SUBMIT'), false);
  assert.equal(roleHasPermission('FIDUCIARY_APPROVER', 'ROLE_ADMINISTER'), false);
  assert.equal(roleHasPermission('FIDUCIARY_ADMIN', 'ROLE_ADMINISTER'), true);

  assert.equal(
    hasAllowedFiduciaryRole('AUDITOR_READONLY', ['FIDUCIARY_OPERATOR', 'FIDUCIARY_ADMIN']),
    false
  );
  assert.equal(
    hasAllowedFiduciaryRole('FIDUCIARY_APPROVER', ['FIDUCIARY_APPROVER', 'FIDUCIARY_ADMIN']),
    true
  );
});

test('P0 Webhooks: raw-body HMAC verification fails closed when unconfigured/invalid and blocks replays', async () => {
  StripeWebhookController.resetForTests();
  SigningWebhookService.resetForTests();

  await withTestServer(async baseUrl => {
    const stripeBody = JSON.stringify({
      id: 'evt_http_replay_1',
      type: 'checkout.session.completed',
      created: Math.floor(Date.now() / 1000),
      data: { object: { id: 'cs_http_1', metadata: { trustId: 'trust-http-1' } } },
    });

    const unconfiguredStripe = await fetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': 'deadbeef',
      },
      body: stripeBody,
    });
    assert.equal(unconfiguredStripe.status, 401);

    const stripeSecret = 'stripe_http_test_secret_' + crypto.randomUUID();
    StripeWebhookController.setRuntimeSecret(stripeSecret);
    const validStripeSig = await StripeWebhookController.computeHmacSignature(
      stripeBody,
      stripeSecret
    );

    const badSigStripe = await fetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': '0'.repeat(64),
      },
      body: stripeBody,
    });
    assert.equal(badSigStripe.status, 401);

    const okStripe = await fetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': validStripeSig,
      },
      body: stripeBody,
    });
    assert.equal(okStripe.status, 200);

    const replayStripe = await fetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': validStripeSig,
      },
      body: stripeBody,
    });
    assert.equal(replayStripe.status, 409);

    const esignPayload = {
      envelopeId: 'env-http-99',
      trustId: 'trust-http-1',
      event: 'envelope-signed' as const,
      timestamp: new Date().toISOString(),
      recipientEmail: 'trustee@example.test',
      ipAddress: '198.51.100.55',
    };
    const esignBody = JSON.stringify(esignPayload);

    const esignSecret = 'esign_http_test_secret_' + crypto.randomUUID();
    SigningWebhookService.setRuntimeSecret(esignSecret);
    const validEsignSig = await SigningWebhookService.generateSignature(esignBody, esignSecret);

    const missingSigEsign = await fetch(`${baseUrl}/api/webhooks/esign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: esignBody,
    });
    assert.equal(missingSigEsign.status, 401);

    const okEsign = await fetch(`${baseUrl}/api/webhooks/esign`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-esign-signature': validEsignSig,
      },
      body: esignBody,
    });
    assert.equal(okEsign.status, 200);

    const replayEsign = await fetch(`${baseUrl}/api/webhooks/esign`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-esign-signature': validEsignSig,
      },
      body: esignBody,
    });
    assert.equal(replayEsign.status, 409);

    await assert.rejects(() =>
      SigningWebhookService.processSigningEvent(esignPayload, () => {})
    );
  });
});

test('P0 Identity Hardening: IdentityVelocityEngine has zero hardcoded salt literals and computes HMAC fingerprints', async () => {
  const source = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/identityVelocityEngine.ts'),
    'utf8'
  );
  assert.equal(source.includes('immutable_fiduciary_salt_token'), false);

  const fp1 = await IdentityVelocityEngine.generateIdentityFingerprint('123-45-6789', '1980-01-01');
  const fp2 = await IdentityVelocityEngine.generateIdentityFingerprint('123-45-6789', '1980-01-01');
  assert.match(fp1, /^[a-f0-9]{64}$/);
  assert.equal(fp1, fp2);
});
