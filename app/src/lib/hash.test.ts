import { describe, expect, it } from 'vitest';
import { hashLink, linkToDocId, sha256Hex24 } from './hash';

describe('hashLink', () => {
  it('returns a deterministic 16-char lowercase hex hash', () => {
    const a = hashLink('https://example.com/article');
    const b = hashLink('https://example.com/article');
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
  });

  it('produces distinct hashes for distinct URLs', () => {
    expect(hashLink('https://example.com/a')).not.toBe(hashLink('https://example.com/b'));
  });
});

describe('linkToDocId', () => {
  it('replaces non-alphanumeric characters with underscores and caps at 200 chars', () => {
    expect(linkToDocId('https://example.com/a?b=1&c=2')).toBe('https___example_com_a_b_1_c_2');
    const longUrl = 'https://example.com/' + 'a'.repeat(250);
    expect(linkToDocId(longUrl)).toHaveLength(200);
  });

  it('handles empty input safely', () => {
    expect(linkToDocId('')).toBe('');
  });
});

describe('sha256Hex24', () => {
  it('returns a deterministic 24-char lowercase hex digest', async () => {
    const h1 = await sha256Hex24('https://example.com/voice');
    const h2 = await sha256Hex24('https://example.com/voice');
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{24}$/);
  });
});
