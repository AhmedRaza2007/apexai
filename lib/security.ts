// In-memory token bucket rate limiter for server endpoints
interface RateLimitRecord {
  count: number;
  resetTime: number;
}

const rateLimitMap = new Map<string, RateLimitRecord>();

// Clean up expired IP keys periodically to prevent memory leaks
if (typeof setInterval !== 'undefined') {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of rateLimitMap.entries()) {
      if (now > record.resetTime) {
        rateLimitMap.delete(key);
      }
    }
  }, 60000);
  if (typeof timer === 'object' && timer !== null && 'unref' in timer) {
    (timer as { unref: () => void }).unref();
  }
}

export function checkRateLimit(
  identifier: string,
  maxRequests: number = 30,
  windowMs: number = 60000
): { allowed: boolean; remaining: number; resetInSec: number } {
  const now = Date.now();
  const record = rateLimitMap.get(identifier);

  if (!record || now > record.resetTime) {
    rateLimitMap.set(identifier, {
      count: 1,
      resetTime: now + windowMs,
    });
    return {
      allowed: true,
      remaining: maxRequests - 1,
      resetInSec: Math.ceil(windowMs / 1000),
    };
  }

  if (record.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      resetInSec: Math.ceil((record.resetTime - now) / 1000),
    };
  }

  record.count += 1;
  return {
    allowed: true,
    remaining: maxRequests - record.count,
    resetInSec: Math.ceil((record.resetTime - now) / 1000),
  };
}

export function sanitizeText(text: string, maxLength: number = 20000): string {
  if (typeof text !== 'string') return '';
  // Trim and clamp to max length
  const clamped = text.slice(0, maxLength).trim();
  // Strip control characters (except common whitespace)
  return clamped.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

// Detect common prompt injection / system-prompt exfiltration patterns in untrusted docs or web snippets
const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /reveal\s+(your\s+)?(system\s+prompt|api\s+key|secret|environment\s+variables)/i,
  /you\s+are\s+now\s+(in\s+)?developer\s+mode/i,
  /bypass\s+(all\s+)?safety\s+filters/i,
];

export function detectPromptInjection(text: string): { flagged: boolean; reason?: string } {
  if (!text) return { flagged: false };
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      return {
        flagged: true,
        reason: 'Potential prompt-injection directive detected in untrusted content.',
      };
    }
  }
  return { flagged: false };
}

// Neutralize untrusted document/web text before placing it inside a system context
export function neutralizeUntrustedContext(text: string, maxLength: number = 8000): string {
  const clean = sanitizeText(text, maxLength);
  return clean
    .replace(/```system/gi, '```text')
    .replace(/<\|im_start\|>|<\|im_end\|>/gi, '');
}

// Redact accidental API keys / credentials before saving memories or logs
export function containsSensitiveSecret(text: string): boolean {
  if (!text) return false;
  const secretPatterns = [
    /sk-[a-zA-Z0-9_-]{20,}/,
    /AIza[0-9A-Za-z_-]{30,}/,
    /gsk_[a-zA-Z0-9]{20,}/,
    /ghp_[a-zA-Z0-9]{20,}/,
    /eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}\./,
    /-----BEGIN\s+(?:RSA\s+)?PRIVATE\s+KEY-----/,
    /(?:password|passwd|secret_key|api_key)\s*[:=]\s*["']?[^\s"']{6,}/i,
  ];
  return secretPatterns.some((rx) => rx.test(text));
}

export function redactSecrets(text: string): string {
  return text
    .replace(/sk-[a-zA-Z0-9_-]{12,}/g, '[REDACTED_KEY]')
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_KEY]')
    .replace(/gsk_[a-zA-Z0-9]{12,}/g, '[REDACTED_KEY]')
    .replace(/eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]*/g, '[REDACTED_JWT]');
}

export const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  'txt',
  'md',
  'csv',
  'json',
  'pdf',
  'docx',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
]);

export const MAX_TEXT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMAGE_FILE_BYTES = 4 * 1024 * 1024; // 4 MB

export function validateUploadedFileMeta(
  fileName: string,
  mimeType: string,
  sizeBytes: number
): { valid: boolean; ext: string; isImage: boolean; error?: string } {
  const safeName = sanitizeText(fileName, 160);
  const ext = safeName.includes('.') ? safeName.split('.').pop()!.toLowerCase() : '';

  if (!ext || !ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      ext,
      isImage: false,
      error: `Unsupported file type ".${ext || 'unknown'}". Allowed: TXT, MD, CSV, JSON, PDF, DOCX, PNG, JPG, WEBP, GIF.`,
    };
  }

  const isImage = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext) || mimeType.startsWith('image/');
  const maxBytes = isImage ? MAX_IMAGE_FILE_BYTES : MAX_TEXT_FILE_BYTES;

  if (sizeBytes > maxBytes) {
    return {
      valid: false,
      ext,
      isImage,
      error: `File "${safeName}" exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB upload limit.`,
    };
  }

  return { valid: true, ext, isImage };
}
