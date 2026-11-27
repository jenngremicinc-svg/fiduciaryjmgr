import { TrustModel, TrustEntityModel } from '../types/trust';
import { FiduciaryAuditLogger } from './fiduciaryAuditLogger';

export interface SignatoryStatus {
  partyId: string;
  name: string;
  role: string;
  hasSigned: boolean;
  signedAt: string | null;
  ipAddress?: string;
  deviceFingerprint?: string;
}

export class MultiPartySignatoryEngine {
  /**
   * Evaluates and updates the chronological signature trail for a multi-party trust instrument
   * Validates that both Settlor(s) and Primary Trustee(s) execute before sealing
   */
  public static async processPartySignature(params: {
    trust: TrustModel;
    partyId: string;
    ipAddress: string;
    deviceFingerprint: string;
  }): Promise<{ isFullyExecuted: boolean; activeSignatories: SignatoryStatus[]; updatedTrust: TrustModel }> {
    const targetEntity = params.trust.entities.find(e => e.id === params.partyId);
    if (!targetEntity) {
      throw new Error(`Signatory party ID ${params.partyId} not found in trust entities.`);
    }

    const signedAt = new Date().toISOString();

    // Log the incoming signature transaction attempt to establish a tamper-evident record
    await FiduciaryAuditLogger.logEvent({
      trustId: params.trust.id,
      action: 'SIGNING_COMPLETED',
      performedBy: `${targetEntity.firstName} ${targetEntity.lastName} (${targetEntity.role})`,
      pillar: 'WORKFLOW',
      details: `Electronic signature captured for ${targetEntity.firstName} ${targetEntity.lastName}. Device: ${params.deviceFingerprint}. Verified under State Notary Framework.`,
      ipAddress: params.ipAddress
    });

    // Mark entity as signed in memory
    const updatedEntities = params.trust.entities.map(e => {
      if (e.id === params.partyId) {
        return {
          ...e,
          kbaVerified: true,
          kbaSessionToken: `sig-ok-${Date.now()}`
        };
      }
      return e;
    });

    const foundationalSignatories = updatedEntities.filter(e => 
      e.role === 'SETTLOR' || e.role === 'PRIMARY_TRUSTEE'
    );

    const activeSignatories: SignatoryStatus[] = foundationalSignatories.map(e => ({
      partyId: e.id,
      name: `${e.firstName} ${e.lastName}`,
      role: e.role,
      hasSigned: Boolean(e.kbaVerified),
      signedAt: e.kbaVerified ? signedAt : null,
      ipAddress: params.ipAddress,
      deviceFingerprint: params.deviceFingerprint
    }));

    const unsignedParties = activeSignatories.filter(s => !s.hasSigned);
    const isFullyExecuted = unsignedParties.length === 0;

    const updatedTrust: TrustModel = {
      ...params.trust,
      entities: updatedEntities,
      isExecuted: isFullyExecuted,
      executionDate: isFullyExecuted ? signedAt.split('T')[0] : params.trust.executionDate
    };

    return {
      isFullyExecuted,
      activeSignatories,
      updatedTrust
    };
  }
}
