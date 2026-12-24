/**
 * 64-bit FNV-1a link hash matching Build 804 byte-for-byte so Firestore
 * state/readState.readHashes resolve identically across both apps.
 */
export function hashLink(str: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0xc2b2ae35;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/**
 * Firestore document ID for saved and readLater buckets (matches Build 804).
 */
export function linkToDocId(link: string): string {
  return String(link || '')
    .replace(/[^a-zA-Z0-9]/g, '_')
    .substring(0, 200);
}

/**
 * SHA-256 24-hex-char document ID for voiceQueue items (matches Build 804).
 */
export async function sha256Hex24(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(input || '')));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24);
}

