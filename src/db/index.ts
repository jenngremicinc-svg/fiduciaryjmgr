/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * PostgreSQL Connection Pool & Drizzle ORM Instance (Object Method)
 */

import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function resolvePgSslConfig(
  env: Record<string, string | undefined> = process.env
): false | { rejectUnauthorized: boolean } {
  const mode = (env.SQL_SSL || '').trim().toLowerCase();
  if (mode === 'false' || mode === 'disable') {
    return false;
  }
  if (mode === 'true' || mode === 'require' || mode === 'verify-full') {
    return { rejectUnauthorized: env.SQL_SSL_REJECT_UNAUTHORIZED !== 'false' };
  }
  const host = (env.SQL_HOST || '').trim();
  if (!host || host === 'localhost' || host === '127.0.0.1' || host.startsWith('/')) {
    return false;
  }
  return { rejectUnauthorized: true };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      ssl: resolvePgSslConfig(),
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
