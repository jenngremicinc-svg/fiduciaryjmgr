/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Full-Stack Express Server with Firebase Auth Verification,
 * Cloud SQL (Drizzle ORM), and Vite Dev/Prod Asset Serving
 */

import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { getOrCreateUser } from './src/db/users.ts';
import {
  getUserRetentionRegistry,
  upsertRetentionRegistryRecord,
} from './src/db/retentionRepository.ts';

async function startServer() {
  const app = express();
  const port = 3000;

  app.use(express.json({ limit: '1mb' }));

  // Authenticated user profile sync in Cloud SQL
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      const user = await getOrCreateUser(uid, req.user?.email || '');
      return res.json({ user });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Failed to synchronize user';
      console.error('GET /api/me error:', error);
      return res.status(500).json({ error: message });
    }
  });

  // Authenticated Cloud SQL Retention Registry endpoints
  app.get('/api/retention-registry', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }
      await getOrCreateUser(uid, req.user?.email || '');
      const records = await getUserRetentionRegistry(uid);
      return res.json({ records });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Failed to load retention registry';
      console.error('GET /api/retention-registry error:', error);
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/retention-registry', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized: Missing UID' });
      }

      const {
        documentId,
        title,
        documentType,
        retentionDomain,
        policyCode,
        effectiveDate,
        scheduledDeletionDate,
        legalHoldOverride,
      } = req.body ?? {};

      if (
        typeof documentId !== 'string' ||
        typeof title !== 'string' ||
        typeof documentType !== 'string' ||
        typeof retentionDomain !== 'string' ||
        typeof policyCode !== 'string' ||
        typeof effectiveDate !== 'string'
      ) {
        return res.status(400).json({ error: 'Invalid retention registry payload.' });
      }

      const saved = await upsertRetentionRegistryRecord(uid, req.user?.email || '', {
        documentId: documentId.trim().slice(0, 128),
        title: title.trim().slice(0, 200),
        documentType: documentType.trim().slice(0, 48),
        retentionDomain: retentionDomain.trim().slice(0, 48),
        policyCode: policyCode.trim().slice(0, 32),
        effectiveDate: effectiveDate.trim().slice(0, 10),
        scheduledDeletionDate:
          scheduledDeletionDate === null
            ? null
            : String(scheduledDeletionDate || '').slice(0, 10),
        legalHoldOverride: Boolean(legalHoldOverride),
      });

      return res.status(201).json({ record: saved });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Failed to save retention record';
      console.error('POST /api/retention-registry error:', error);
      return res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
