import crypto from 'node:crypto';

const ephemeralMasterKey = crypto.randomBytes(32);
const ephemeralHmacSecret = crypto.randomBytes(32);

function getMasterKey(): { key: Buffer; keyId: string } {
  const envKey = process.env['CHEIRON_MASTER_KEY']?.trim();
  if (envKey && envKey.length >= 16) {
    return {
      key: crypto.createHash('sha256').update(envKey).digest(),
      keyId: 'env-v1',
    };
  }
  return {
    key: ephemeralMasterKey,
    keyId: 'ephemeral-session',
  };
}

function getHmacSecret(): Buffer {
  const envSecret = process.env['CHEIRON_HMAC_SECRET']?.trim();
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  return ephemeralHmacSecret;
}

export function isPersistentKeyConfigured(): boolean {
  const envKey = process.env['CHEIRON_MASTER_KEY']?.trim();
  return Boolean(envKey && envKey.length >= 16);
}

export function encryptString(plainText: string): { cipherText: string; keyId: string } {
  const { key, keyId } = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const packed = Buffer.concat([iv, tag, encrypted]).toString('base64');
  return { cipherText: `ch1:${packed}`, keyId };
}

export function decryptString(cipherText: string): string | null {
  if (!cipherText || !cipherText.startsWith('ch1:')) return null;
  try {
    const raw = Buffer.from(cipherText.slice(4), 'base64');
    if (raw.length < 28) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const { key } = getMasterKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value.trim()).digest('hex');
}

export function hashCpuId(rawCpuId: string): string {
  return sha256Hex(`cheiron-cpu::${rawCpuId.trim().toUpperCase()}`);
}

export function maskCpuId(rawOrHash: string): string {
  const clean = rawOrHash.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (clean.length <= 8) return clean;
  return `${clean.slice(0, 6)}••••${clean.slice(-4)}`;
}

export function signHmac(payload: string): string {
  return crypto.createHmac('sha256', getHmacSecret()).update(payload).digest('hex');
}

export function verifyHmac(payload: string, signatureHex: string): boolean {
  try {
    const expected = Buffer.from(signHmac(payload), 'hex');
    const actual = Buffer.from(signatureHex, 'hex');
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function generateCode(prefix: string, bytes = 6): string {
  const token = crypto.randomBytes(bytes).toString('hex').toUpperCase();
  const parts = token.match(/.{1,4}/g) || [token];
  return `${prefix}-${parts.join('-')}`;
}

export function createRegistrationToken(
  ttlMinutes = 60,
  clientId?: number | null,
  orderId?: number | null,
): string {
  const exp = Date.now() + ttlMinutes * 60 * 1000;
  const payload = JSON.stringify({
    exp,
    cid: clientId ?? null,
    oid: orderId ?? null,
    n: crypto.randomBytes(6).toString('hex'),
  });
  const b64 = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = signHmac(b64).slice(0, 24);
  return `${b64}.${sig}`;
}

export function verifyRegistrationToken(token: string): {
  valid: boolean;
  clientId: number | null;
  orderId: number | null;
  expired?: boolean;
} {
  if (!token || !token.includes('.')) return { valid: false, clientId: null, orderId: null };
  const [b64, sig] = token.split('.');
  if (!b64 || !sig) return { valid: false, clientId: null, orderId: null };
  const expectedSig = signHmac(b64).slice(0, 24);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, clientId: null, orderId: null };
  }
  try {
    const decoded = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    if (typeof decoded.exp !== 'number' || Date.now() > decoded.exp) {
      return { valid: false, clientId: null, orderId: null, expired: true };
    }
    return {
      valid: true,
      clientId: typeof decoded.cid === 'number' ? decoded.cid : null,
      orderId: typeof decoded.oid === 'number' ? decoded.oid : null,
    };
  } catch {
    return { valid: false, clientId: null, orderId: null };
  }
}

// XOR + Base64 obfuscation for embedded runtime literals (server URL, split hashes)
export function xorEncodeToBytes(plainText: string, keyBytes: number[]): number[] {
  const buf = Buffer.from(plainText, 'utf8');
  return Array.from(buf).map((byte, i) => byte ^ keyBytes[i % keyBytes.length]);
}

export function randomKeyBytes(length = 16): number[] {
  return Array.from(crypto.randomBytes(length));
}

// Derive deterministic probe envelope encryption using registration token
export function decryptProbeEnvelope(envelopeB64: string, token: string): string | null {
  try {
    const raw = Buffer.from(envelopeB64, 'base64');
    const key = crypto.createHash('sha256').update(token).digest();
    const out = Buffer.alloc(raw.length);
    for (let i = 0; i < raw.length; i++) {
      out[i] = raw[i] ^ key[i % key.length];
    }
    return out.toString('utf8');
  } catch {
    return null;
  }
}

// --- RFC 6238 TOTP (Google Authenticator / Authy compatible) ---
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.replace(/=+$/, '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function buildOtpAuthUri(email: string, secretBase32: string, issuer = 'Cheiron'): string {
  const label = encodeURIComponent(`${issuer}:${email}`);
  const iss = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${iss}&algorithm=SHA1&digits=6&period=30`;
}

function generateHotp(secret: Buffer, counter: number): string {
  const buf = Buffer.alloc(8);
  let tmp = counter;
  for (let i = 7; i >= 0; i--) {
    buf[i] = tmp & 0xff;
    tmp = Math.floor(tmp / 256);
  }
  const hmac = crypto.createHmac('sha1', secret).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secretBase32: string, userCode: string, window = 1): boolean {
  const normalized = userCode.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;
  const secret = base32Decode(secretBase32);
  const counter = Math.floor(Date.now() / 30000);
  for (let step = -window; step <= window; step++) {
    const candidate = generateHotp(secret, counter + step);
    const a = Buffer.from(candidate);
    const b = Buffer.from(normalized);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}
