/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Express Middleware for Firebase ID Token Verification & Server-Side RBAC
 */

import { Request, Response, NextFunction } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import type { ServerFiduciaryRole } from '../db/users.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  fiduciaryRole?: ServerFiduciaryRole;
}

export type TokenVerifier = (token: string) => Promise<DecodedIdToken>;

export function createRequireAuth(verifier?: TokenVerifier) {
  const verifyFn: TokenVerifier = verifier || ((token) => adminAuth.verifyIdToken(token));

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
      const decodedToken = await verifyFn(token);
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
    } catch (error) {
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
