import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const AUTH_DIR = path.resolve(process.cwd(), 'auth_info');
const SESSION_PREFIX = 'NOVA-MD~';

/**
 * Restores creds.json from a NOVA-MD~ base64/gzip SESSION_ID if auth_info/creds.json does not exist yet.
 */
export function restoreSessionFromEnv(sessionId) {
  if (!sessionId || typeof sessionId !== 'string') return false;
  const trimmed = sessionId.trim();
  if (!trimmed) return false;

  fs.mkdirSync(AUTH_DIR, { recursive: true });
  const credsPath = path.join(AUTH_DIR, 'creds.json');
  if (fs.existsSync(credsPath)) return false;

  try {
    const payload = trimmed.startsWith(SESSION_PREFIX)
      ? trimmed.slice(SESSION_PREFIX.length)
      : trimmed;

    const rawBuffer = Buffer.from(payload, 'base64');
    let jsonStr;
    try {
      jsonStr = zlib.gunzipSync(rawBuffer).toString('utf8');
    } catch {
      jsonStr = rawBuffer.toString('utf8');
    }

    // Validate JSON before writing
    JSON.parse(jsonStr);
    fs.writeFileSync(credsPath, jsonStr, 'utf8');
    return true;
  } catch (err) {
    console.error('[SESSION] Failed to restore SESSION_ID:', err.message);
    return false;
  }
}

/**
 * Exports auth_info/creds.json into a portable NOVA-MD~<gzip+base64> string.
 */
export function exportSessionString() {
  const credsPath = path.join(AUTH_DIR, 'creds.json');
  if (!fs.existsSync(credsPath)) {
    throw new Error('No active session credentials found in auth_info/creds.json');
  }
  const raw = fs.readFileSync(credsPath, 'utf8');
  const compressed = zlib.gzipSync(Buffer.from(raw, 'utf8'));
  return `${SESSION_PREFIX}${compressed.toString('base64')}`;
}
