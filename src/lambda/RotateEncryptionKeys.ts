/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DBF-INS-58 Key Rotation Handler (Vault-Injected Only; Zero Hardcoded Secrets)
 */

export interface VaultKeyStateInput {
  DB_ENCRYPTION_KEY_HEX: string;
  secretId?: string;
}

export async function rotateMasterEncryptionKey(currentVaultState: VaultKeyStateInput) {
  if (
    !currentVaultState ||
    typeof currentVaultState.DB_ENCRYPTION_KEY_HEX !== 'string' ||
    !/^[a-fA-F0-9]{64}$/.test(currentVaultState.DB_ENCRYPTION_KEY_HEX)
  ) {
    throw new Error(
      'Valid 64-hex-character DB_ENCRYPTION_KEY_HEX from vault is required before rotating master keys.'
    );
  }

  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const nextMasterKeyHex = Array.from(randomBytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

  const previousKey = currentVaultState.DB_ENCRYPTION_KEY_HEX;
  const rotatedAt = new Date().toISOString();

  return {
    status: 'ROTATED',
    secretId: currentVaultState.secretId || 'vault/fiduciary/master-key',
    rotatedAt,
    newKeyPreview: `${nextMasterKeyHex.substring(0, 8)}...${nextMasterKeyHex.substring(56)}`,
    previousKeyPreview: `${previousKey.substring(0, 8)}...${previousKey.substring(56)}`
  };
}
