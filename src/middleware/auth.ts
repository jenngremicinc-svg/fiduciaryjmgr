/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Express Middleware for Firebase ID Token Verification & Identity Extraction (AUTH-01, AUTH-02, AUTH-04)
 * Enforces server-side signature verification and revocation checking (checkRevoked = true).
 * Never extracts financial roles or tenant authority from identity claims, email, or headers.
 */

import { Request, Response, NextFunction } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export type ServerFiduciaryRole =
  | 'FIDUCIARY_ADMIN'
  | 'FIDUCIARY_OPERATOR'
  | 'FIDUCIARY_APPROVER'
  | 'AUDITOR_READONLY';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  fiduciaryRole?: ServerFiduciaryRole;
}

export type TokenVerifier = (token: string, checkRevoked?: boolean) => Promise<DecodedIdToken>;

export const VALID_FIDUCIARY_ROLES: readonly ServerFiduciaryRole[] = [
  'FIDUCIARY_ADMIN',
  'FIDUCIARY_OPERATOR',
  'FIDUCIARY_APPROVER',
  'AUDITOR_READONLY',
];

export function isValidFiduciaryRole(role: unknown): role is ServerFiduciaryRole {
  return (
    typeof role === 'string' &&
    VALID_FIDUCIARY_ROLES.includes(role as ServerFiduciaryRole)
  );
}

export function createRequireAuth(verifier?: TokenVerifier) {
  const verifyFn: TokenVerifier =
    verifier || ((token, checkRevoked = true) => adminAuth.verifyIdToken(token, checkRevoked));

  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized: Missing token' });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return res.status(401).json({ error: 'Unauthorized: Empty token' });
    }

    try {
      const decodedToken = await verifyFn(token, true);
      if (!decodedToken.uid) {
        return res.status(401).json({ error: 'Unauthorized: Invalid token subject' });
      }
      if (decodedToken.email_verified !== true) {
        return res.status(403).json({
          error: 'Forbidden: Verified email address is required for fiduciary access',
        });
      }
      req.user = decodedToken;
      next();
    } catch (error: unknown) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'auth/id-token-revoked' || code === 'auth/user-disabled') {
        return res.status(401).json({
          error: 'Unauthorized: Session token has been revoked or account disabled',
        });
      }
      console.error('Error verifying Firebase ID token:', error);
      return res.status(401).json({ error: 'Unauthorized: Invalid token' });
    }
  };
}

export const requireAuth = createRequireAuth();

export function hasAllowedFiduciaryRole(
  role: ServerFiduciaryRole | string,
  allowedRoles: readonly ServerFiduciaryRole[]
): boolean {
  if (role === 'FIDUCIARY_ADMIN') {
    return true;
  }
  return allowedRoles.includes(role as ServerFiduciaryRole);
}
