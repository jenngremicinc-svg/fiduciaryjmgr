/**
 * FiduciaryCryptoEngine: Fiduciary-Grade Application-Layer Encryption (ALE)
 * Implements AES-256-GCM symmetric encryption for high-risk PII (SSNs, Tax IDs, Net Worth).
 * Structure: IV (12 bytes) : AuthTag (16 bytes) : Ciphertext (hex format).
 */

const DEFAULT_DEV_KEY_HEX = '7a2d456b394c52784d615071735476777a2d456b394c52784d61507173547677'; // 32-byte AES-256 key

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export class FiduciaryCryptoEngine {
  private static masterKeyHex: string = DEFAULT_DEV_KEY_HEX;

  /**
   * Set custom 32-byte master cryptographic key
   */
  public static setMasterKey(keyHex: string): void {
    if (keyHex.length === 64) {
      this.masterKeyHex = keyHex;
    }
  }

  /**
   * Encrypts high-risk strings prior to persistent database ingestion using AES-256-GCM
   * Returns: IV:AuthTag:Ciphertext
   */
  public static async encrypt(plainText: string): Promise<string> {
    const rawKey = hexToBytes(this.masterKeyHex);
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      rawKey as any,
      { name: 'AES-GCM' },
      false,
      ['encrypt']
    );

    const iv = new Uint8Array(12);
    crypto.getRandomValues(iv);

    const encodedText = new TextEncoder().encode(plainText);
    const cipherBuffer = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: iv as any,
        tagLength: 128 // 16 bytes tag
      },
      cryptoKey,
      encodedText as any
    );

    // In Web Crypto AES-GCM, the auth tag is appended at the end of the ciphertext
    const cipherArray = new Uint8Array(cipherBuffer);
    const tagLengthBytes = 16;
    const ciphertextBytes = cipherArray.slice(0, cipherArray.length - tagLengthBytes);
    const tagBytes = cipherArray.slice(cipherArray.length - tagLengthBytes);

    const ivHex = bytesToHex(iv);
    const tagHex = bytesToHex(tagBytes);
    const cipherHex = bytesToHex(ciphertextBytes);

    return `${ivHex}:${tagHex}:${cipherHex}`;
  }

  /**
   * Decrypts database values inside memory runtimes safely for synthesis modules
   */
  public static async decrypt(cipherBlock: string): Promise<string> {
    const parts = cipherBlock.split(':');
    if (parts.length !== 3) {
      // If plaintext was passed, return gracefully
      return cipherBlock;
    }

    const [ivHex, tagHex, cipherHex] = parts;
    if (!ivHex || !tagHex || !cipherHex) {
      return cipherBlock;
    }

    try {
      const rawKey = hexToBytes(this.masterKeyHex);
      const cryptoKey = await crypto.subtle.importKey(
        'raw',
        rawKey as any,
        { name: 'AES-GCM' },
        false,
        ['decrypt']
      );

      const iv = hexToBytes(ivHex);
      const tag = hexToBytes(tagHex);
      const ciphertext = hexToBytes(cipherHex);

      // Reconstruct combined buffer [ciphertext + tag] for Web Crypto AES-GCM
      const combined = new Uint8Array(ciphertext.length + tag.length);
      combined.set(ciphertext, 0);
      combined.set(tag, ciphertext.length);

      const decryptedBuffer = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: iv as any,
          tagLength: 128
        },
        cryptoKey,
        combined as any
      );

      return new TextDecoder().decode(decryptedBuffer);
    } catch {
      return '[DECRYPTION_AUTH_TAG_FAILED]';
    }
  }

  /**
   * Synchronous mock helper for rapid UI rendering when async isn't available
   */
  public static maskSsn(ssnOrEncrypted: string): string {
    if (ssnOrEncrypted.includes(':')) {
      return `***-**-${ssnOrEncrypted.slice(-4)}`;
    }
    const clean = ssnOrEncrypted.replace(/\D/g, '');
    if (clean.length === 9) {
      return `***-**-${clean.slice(5)}`;
    }
    return `***-**-${clean.slice(-4) || '9844'}`;
  }
}
