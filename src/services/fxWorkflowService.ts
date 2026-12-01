/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Explicit Controlled FX Workflow Service (P0-A4-R3)
 * Enforces explicit multi-currency accounting through dual balanced single-currency
 * journals routed via FX clearing accounts, using exact BigInt fixed-point rate conversion
 * (never implicit conversion, netting, or floating-point rounding).
 */

import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { db } from '../db/index.ts';
import * as schema from '../db/schema.ts';
import {
  assertSupportedCurrency,
  fromMinorUnitsExact,
  parseAuthoritativeMonetaryInput,
} from '../db/schema.ts';
import {
  createLedgerRepository,
  LedgerValidationError,
} from '../db/ledgerRepository.ts';
import { createAuthorizationService } from './authorizationService.ts';

export type FxDb = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface ExecuteFxSettlementInput {
  uid: string;
  email: string;
  tenantId: string;
  ipAddress: string;
  idempotencyKey: string;
  authorizationRef: string;
  description: string;
  sourceCurrency: string;
  targetCurrency: string;
  sourceAmount: string | number;
  fxRate: string; // Positive decimal string up to 6 decimal places
  sourceDebitAccount: string;
  fxClearingSourceAccount: string;
  fxClearingTargetAccount: string;
  targetCreditAccount: string;
}

const FX_RATE_SCALE_N = 6n;
const FX_RATE_DIVISOR = 10n ** FX_RATE_SCALE_N;

/**
 * Parses an FX rate decimal string (scale 6) into BigInt units without JS Number().
 */
export function parseFxRateExact(rate: string): bigint {
  if (typeof rate !== 'string') {
    throw new LedgerValidationError('FX rate must be an exact decimal string.');
  }
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(rate);
  if (!match) {
    throw new LedgerValidationError(`Invalid FX rate decimal format: "${rate}".`);
  }
  const [, whole, fractional = ''] = match;
  if (fractional.length > Number(FX_RATE_SCALE_N)) {
    throw new LedgerValidationError('FX rate exceeds permitted scale (6 decimal places).');
  }
  const padded = fractional.padEnd(Number(FX_RATE_SCALE_N), '0');
  const rateUnits = BigInt(whole) * FX_RATE_DIVISOR + BigInt(padded || '0');
  if (rateUnits <= 0n) {
    throw new LedgerValidationError('FX rate must be strictly positive.');
  }
  return rateUnits;
}

/**
 * Computes converted target minor units from source minor units and scale-6 FX rate
 * using deterministic round-half-even (banker's rounding) in BigInt arithmetic.
 */
export function convertAmountWithFxRateExact(
  sourceMinorUnits: bigint,
  fxRateScale6: bigint
): bigint {
  if (sourceMinorUnits <= 0n) {
    throw new LedgerValidationError('FX source amount must be strictly positive.');
  }
  const numerator = sourceMinorUnits * fxRateScale6;
  const quotient = numerator / FX_RATE_DIVISOR;
  const remainder = numerator % FX_RATE_DIVISOR;
  const half = FX_RATE_DIVISOR / 2n;

  if (remainder > half) {
    return quotient + 1n;
  }
  if (remainder === half && quotient % 2n === 1n) {
    return quotient + 1n;
  }
  return quotient;
}

export function createFxWorkflowService(database: FxDb = db) {
  const authorization = createAuthorizationService(database);
  const ledger = createLedgerRepository(database);

  async function executeFxSettlement(input: ExecuteFxSettlementInput) {
    await authorization.authorizeOperation({
      uid: input.uid,
      email: input.email,
      tenantId: input.tenantId,
      permission: 'FX_WORKFLOW_EXECUTE',
      ipAddress: input.ipAddress,
      resource: 'POST /api/ledger/fx-settlement',
      auditDecision: true,
    });

    if (!input.authorizationRef || input.authorizationRef.trim().length < 4) {
      throw new LedgerValidationError('FX workflow requires a valid authorizationRef.');
    }
    if (!input.idempotencyKey || input.idempotencyKey.trim().length < 3) {
      throw new LedgerValidationError('FX workflow requires a valid idempotencyKey.');
    }

    let sourceCurrency: string;
    let targetCurrency: string;
    try {
      sourceCurrency = assertSupportedCurrency(input.sourceCurrency);
      targetCurrency = assertSupportedCurrency(input.targetCurrency);
    } catch (err) {
      throw new LedgerValidationError(
        err instanceof Error ? err.message : 'Unsupported currency in FX workflow.'
      );
    }

    if (sourceCurrency === targetCurrency) {
      throw new LedgerValidationError(
        'FX workflow requires distinct sourceCurrency and targetCurrency.'
      );
    }

    let sourceMinor: bigint;
    try {
      sourceMinor = parseAuthoritativeMonetaryInput(input.sourceAmount);
    } catch (err) {
      throw new LedgerValidationError(
        err instanceof Error ? err.message : 'Invalid FX sourceAmount.'
      );
    }

    const rateScale6 = parseFxRateExact(input.fxRate);
    const targetMinor = convertAmountWithFxRateExact(sourceMinor, rateScale6);
    if (targetMinor <= 0n) {
      throw new LedgerValidationError('FX conversion resulted in zero target amount.');
    }

    const sourceExact = fromMinorUnitsExact(sourceMinor);
    const targetExact = fromMinorUnitsExact(targetMinor);
    const baseKey = input.idempotencyKey.trim();

    const sourceLeg = await ledger.submitLedgerEntryInDb(
      input.uid,
      input.email,
      input.tenantId,
      {
        entryNumber: `FX-SRC-${baseKey}`,
        description: `[FX ${input.authorizationRef.trim()}] ${input.description} (${sourceCurrency}->${targetCurrency} @ ${input.fxRate})`,
        currency: sourceCurrency,
        idempotencyKey: `fx::src::${baseKey}`,
        lines: [
          {
            accountNumber: input.sourceDebitAccount,
            debit: sourceExact,
            credit: '0',
            currency: sourceCurrency,
          },
          {
            accountNumber: input.fxClearingSourceAccount,
            debit: '0',
            credit: sourceExact,
            currency: sourceCurrency,
          },
        ],
      },
      input.ipAddress
    );

    const targetLeg = await ledger.submitLedgerEntryInDb(
      input.uid,
      input.email,
      input.tenantId,
      {
        entryNumber: `FX-TGT-${baseKey}`,
        description: `[FX ${input.authorizationRef.trim()}] ${input.description} (${sourceCurrency}->${targetCurrency} @ ${input.fxRate})`,
        currency: targetCurrency,
        idempotencyKey: `fx::tgt::${baseKey}`,
        lines: [
          {
            accountNumber: input.fxClearingTargetAccount,
            debit: targetExact,
            credit: '0',
            currency: targetCurrency,
          },
          {
            accountNumber: input.targetCreditAccount,
            debit: '0',
            credit: targetExact,
            currency: targetCurrency,
          },
        ],
      },
      input.ipAddress
    );

    return {
      authorizationRef: input.authorizationRef.trim(),
      sourceCurrency,
      targetCurrency,
      fxRate: input.fxRate,
      sourceAmountExact: sourceExact,
      targetAmountExact: targetExact,
      sourceLeg,
      targetLeg,
    };
  }

  return {
    executeFxSettlement,
  };
}
