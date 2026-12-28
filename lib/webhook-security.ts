// Server-only cryptographic webhook signature verification utilities
// Never import this module into client components.

import crypto from 'node:crypto';

function safeTimingEqualHex(expectedHex: string, actualHex: string): boolean {
  const cleanExpected = expectedHex.trim().toLowerCase();
  const cleanActual = actualHex.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(cleanExpected) || !/^[0-9a-f]+$/.test(cleanActual)) {
    return false;
  }
  const bufExpected = Buffer.from(cleanExpected, 'hex');
  const bufActual = Buffer.from(cleanActual, 'hex');
  if (bufExpected.length === 0 || bufExpected.length !== bufActual.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufExpected, bufActual);
}

/**
 * Verifies Lemon Squeezy `X-Signature` header (HMAC-SHA256 hex digest of raw body).
 */
export function verifyLemonSqueezySignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string | undefined
): boolean {
  if (!secret || !secret.trim() || !signatureHeader || !rawBody) {
    return false;
  }
  const expected = crypto.createHmac('sha256', secret.trim()).update(rawBody, 'utf8').digest('hex');
  return safeTimingEqualHex(expected, signatureHeader);
}

/**
 * Verifies Stripe `Stripe-Signature` header (`t=<unix>,v1=<hex>,...`) using HMAC-SHA256
 * over `${timestamp}.${rawBody}` with replay-window enforcement.
 */
export function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string | undefined,
  toleranceSec: number = 300,
  nowEpochSec: number = Math.floor(Date.now() / 1000)
): boolean {
  if (!secret || !secret.trim() || !signatureHeader || !rawBody) {
    return false;
  }

  const parts = signatureHeader.split(',').map((p) => p.trim());
  let timestampStr = '';
  const signatures: string[] = [];

  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key === 't') timestampStr = val;
    if (key === 'v1' && val) signatures.push(val);
  }

  const timestamp = Number(timestampStr);
  if (!Number.isFinite(timestamp) || timestamp <= 0 || signatures.length === 0) {
    return false;
  }

  if (toleranceSec > 0 && Math.abs(nowEpochSec - timestamp) > toleranceSec) {
    return false;
  }

  const signedPayload = `${timestampStr}.${rawBody}`;
  const expected = crypto.createHmac('sha256', secret.trim()).update(signedPayload, 'utf8').digest('hex');

  return signatures.some((sig) => safeTimingEqualHex(expected, sig));
}
