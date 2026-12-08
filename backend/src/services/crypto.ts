import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const VERSION = 'v1';
const IV_BYTES = 12;

/**
 * Symmetric encryption for secrets stored in the database (AES-256-GCM).
 * Ciphertext format: `v1:<iv>:<authTag>:<ciphertext>`, each part base64url.
 */
export class SecretBox {
  private readonly key: Buffer;

  constructor(secret: string) {
    this.key = Buffer.from(
      hkdfSync('sha256', secret, 'unitracker', 'unitracker/secret-box/v1', 32),
    );
  }

  /** Uses ENCRYPTION_KEY when set, otherwise a key derived from JWT_SECRET. */
  static fromEnv(env: { ENCRYPTION_KEY?: string; JWT_SECRET: string }): SecretBox {
    return new SecretBox(env.ENCRYPTION_KEY ?? `jwt:${env.JWT_SECRET}`);
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [VERSION, iv, tag, ciphertext]
      .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
      .join(':');
  }

  /** Returns null when the value cannot be decrypted (e.g. the key changed). */
  decrypt(payload: string): string | null {
    const [version, iv, tag, ciphertext] = payload.split(':');
    if (version !== VERSION || !iv || !tag || ciphertext === undefined) return null;
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64url'));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([
        decipher.update(Buffer.from(ciphertext, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      return null;
    }
  }
}

/** `123456789:AAH4kq...` → `123456789:AAH...***` (never reveals more than 3 secret chars). */
export function maskBotToken(token: string): string {
  const [id, secret] = token.split(':');
  if (id && secret) return `${id}:${secret.slice(0, 3)}...***`;
  return `${token.slice(0, 3)}...***`;
}

export const isMaskedToken = (value: string) => value.includes('***');
