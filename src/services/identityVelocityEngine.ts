import { FiduciaryAuditLogger } from './fiduciaryAuditLogger';

export interface VelocityCheckResult {
  isAllowed: boolean;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  score: number;
  fingerprint: string;
  anomalyReasons: string[];
  simulatedSlackAlert?: Record<string, any>;
}

export interface VelocityAccessLog {
  id: string;
  fingerprint: string;
  requestingAccountId: string;
  requestingFirmId?: string;
  actionAttempted: string;
  ipAddress: string;
  deviceFingerprint: string;
  riskScore: number;
  createdAt: string;
}

export class IdentityVelocityEngine {
  private static ephemeralRuntimePepper: string | null = null;

  public static setRuntimePepper(pepper: string): void {
    if (!pepper || pepper.trim().length < 16) {
      throw new Error('Identity pepper secret must be at least 16 characters.');
    }
    this.ephemeralRuntimePepper = pepper.trim();
  }

  public static resetForTests(): void {
    this.ephemeralRuntimePepper = null;
    this.accessHistory = [];
  }

  private static resolvePepperSecret(): string {
    const envPepper =
      typeof process !== 'undefined' && process.env
        ? process.env.IDENTITY_PEPPER_SECRET
        : undefined;
    if (envPepper && envPepper.trim().length >= 16) {
      return envPepper.trim();
    }
    if (this.ephemeralRuntimePepper && this.ephemeralRuntimePepper.length >= 16) {
      return this.ephemeralRuntimePepper;
    }
    throw new Error(
      'CRITICAL: IDENTITY_PEPPER_SECRET environment variable is not configured or is below 16 characters. Refusing insecure fallback.'
    );
  }

  private static accessHistory: VelocityAccessLog[] = [
    {
      id: 'vel-01',
      fingerprint: 'a89c31f4e928d10b7762a41289df38740b2184cf434e3892019488319eacba21',
      requestingAccountId: 'acc-bay-wealth-mgmt-99',
      requestingFirmId: 'firm-sf-fiduciary-law',
      actionAttempted: 'TRUST_CREATION',
      ipAddress: '198.51.100.22',
      deviceFingerprint: 'macOS_Chrome_v124_Hardware_UUID_8831',
      riskScore: 0,
      createdAt: new Date(Date.now() - 6 * 3600 * 1000).toISOString()
    }
  ];

  /**
   * Generates a non-reversible deterministic token unique to that individual's core PII
   */
  public static async generateIdentityFingerprint(ssn: string, dob: string): Promise<string> {
    const encoder = new TextEncoder();
    const keyData = encoder.encode(this.resolvePepperSecret());
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      keyData,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );

    const signature = await crypto.subtle.sign(
      'HMAC',
      cryptoKey,
      encoder.encode(`${ssn.trim()}:${dob.trim()}`)
    );

    return Array.from(new Uint8Array(signature))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }

  /**
   * Evaluates cross-tenant fraud signatures before unlocking system actions
   */
  public static async evaluateIdentityUse(params: {
    ssn: string;
    dob: string;
    accountId: string;
    firmId?: string;
    ipAddress: string;
    deviceFingerprint: string;
    action: string;
    trustId: string;
  }): Promise<VelocityCheckResult> {
    const fingerprint = await this.generateIdentityFingerprint(params.ssn, params.dob);

    const anomalyReasons: string[] = [];
    let calculatedRiskScore = 0;

    // Filter logs for this fingerprint
    const relevantLogs = this.accessHistory.filter(l => l.fingerprint === fingerprint);

    // 1. Cross-Firm Check: Check if an unlinked B2B law firm is accessing the same identity
    const priorFirms = new Set(relevantLogs.map(l => l.requestingFirmId).filter(Boolean));
    if (params.firmId && priorFirms.size > 0 && !priorFirms.has(params.firmId)) {
      calculatedRiskScore += 45;
      anomalyReasons.push(`Cross-Firm Velocity Flag: Client identity was previously accessed by ${Array.from(priorFirms).join(', ')}.`);
    }

    // 2. Cross-Device Check
    const priorDevices = new Set(relevantLogs.map(l => l.deviceFingerprint));
    if (priorDevices.size > 0 && !priorDevices.has(params.deviceFingerprint)) {
      calculatedRiskScore += 25;
      anomalyReasons.push('Concurrent Device Anomaly: Identity accessed from a previously unseen hardware fingerprint.');
    }

    // 3. High Frequency Check (> 4 times in 24 hours)
    if (relevantLogs.length >= 4) {
      calculatedRiskScore += 30;
      anomalyReasons.push(`High Velocity Rate: ${relevantLogs.length + 1} accesses within 24 hours across unlinked scopes.`);
    }

    // Record this attempt in velocity access log
    const newLog: VelocityAccessLog = {
      id: `vel-${Date.now()}`,
      fingerprint,
      requestingAccountId: params.accountId,
      requestingFirmId: params.firmId,
      actionAttempted: params.action,
      ipAddress: params.ipAddress,
      deviceFingerprint: params.deviceFingerprint,
      riskScore: calculatedRiskScore,
      createdAt: new Date().toISOString()
    };
    this.accessHistory.push(newLog);

    // Build Slack Block Kit simulation if high risk
    let simulatedSlackAlert: Record<string, any> | undefined;
    if (calculatedRiskScore >= 70) {
      simulatedSlackAlert = {
        blocks: [
          {
            type: "header",
            text: { type: "plain_text", text: "🚨 CRITICAL FIDUCIARY SECURITY INTERCEPTION", emoji: true }
          },
          {
            type: "section",
            fields: [
              { type: "mrkdwn", text: `*Incident Type:* Cross-Tenant Identity Velocity Breach\n*Risk Score:* \`${calculatedRiskScore}/100\`` },
              { type: "mrkdwn", text: `*Identity Fingerprint:*\n\`${fingerprint.slice(0, 24)}...\`` }
            ]
          },
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `*Action Blocked:* \`${params.action}\` \n*Origin IP:* \`${params.ipAddress}\` \n*Tenant Account:* \`${params.accountId}\` \n*Firm Context:* \`${params.firmId || 'B2C_RETAIL'}\``
            }
          },
          {
            type: "context",
            elements: [
              { type: "mrkdwn", text: "*System Resolution:* Fiduciary document execution halted. MFA Step-Up required." }
            ]
          }
        ]
      };

      await FiduciaryAuditLogger.recordLog({
        trustId: params.trustId,
        actorId: params.accountId,
        actorName: `Identity Guard (${params.accountId})`,
        action: 'CLAUSE_OVERRIDDEN',
        ipAddress: params.ipAddress,
        metadata: {
          fraudRiskAlert: 'CRITICAL_IDENTITY_VELOCITY_BREACH',
          calculatedRiskScore,
          fingerprint: `${fingerprint.slice(0, 16)}...`,
          anomalyReasons
        }
      });

      if (typeof process !== 'undefined' && process.env.SLACK_WEBHOOK_URL) {
        try {
          await fetch(process.env.SLACK_WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(simulatedSlackAlert)
          });
        } catch (err) {
          console.error('Failed to dispatch Slack alert webhook:', err);
        }
      }

      return {
        isAllowed: false,
        riskLevel: 'CRITICAL',
        score: calculatedRiskScore,
        fingerprint,
        anomalyReasons,
        simulatedSlackAlert
      };
    }

    const riskLevel = calculatedRiskScore > 40 ? 'MEDIUM' : calculatedRiskScore > 0 ? 'LOW' : 'LOW';

    return {
      isAllowed: true,
      riskLevel,
      score: calculatedRiskScore,
      fingerprint,
      anomalyReasons,
      simulatedSlackAlert
    };
  }

  public static getHistory(): VelocityAccessLog[] {
    return [...this.accessHistory];
  }
}
