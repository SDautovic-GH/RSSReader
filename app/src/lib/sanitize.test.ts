import { describe, expect, it } from 'vitest';
import {
  cleanAuthor,
  cleanExcerpt,
  decodeEntities,
  formatMergedHeading,
  formatRelativeTime,
  getHostname,
  isSafeHttpUrl,
  safeSetHTML,
  splitSocialLead,
} from './sanitize';

describe('isSafeHttpUrl', () => {
  it('allows http and https URLs', () => {
    expect(isSafeHttpUrl('https://example.com/post')).toBe(true);
    expect(isSafeHttpUrl('http://example.com/post')).toBe(true);
  });

  it('blocks unsafe or invalid schemes', () => {
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('ftp://example.com/file')).toBe(false);
    expect(isSafeHttpUrl('')).toBe(false);
    expect(isSafeHttpUrl('not a url')).toBe(false);
  });
});

describe('decodeEntities', () => {
  it('decodes named and numeric HTML entities', () => {
    expect(decodeEntities('Tom &amp; Jerry &#8217;s &ldquo;show&rdquo;')).toContain('Tom & Jerry');
  });
});

describe('cleanAuthor', () => {
  it('returns empty string for missing values and trims valid authors', () => {
    expect(cleanAuthor(null)).toBe('');
    expect(cleanAuthor(undefined)).toBe('');
    expect(cleanAuthor('  Jane Doe  ')).toBe('Jane Doe');
  });
});

describe('cleanExcerpt', () => {
  it('strips HTML tags and collapses whitespace', () => {
    expect(cleanExcerpt('<p>Hello <b>world</b></p>\n  test')).toBe('Hello world test');
  });
});

describe('getHostname', () => {
  it('strips www prefix and handles invalid URLs gracefully', () => {
    expect(getHostname('https://www.theverge.com/2026/story')).toBe('theverge.com');
    expect(getHostname('not-a-url')).toBe('');
  });
});

describe('formatRelativeTime', () => {
  it('formats minutes, hours, and days', () => {
    const now = 1_700_000_000_000;
    expect(formatRelativeTime(now - 5 * 60_000, now)).toBe('5m');
    expect(formatRelativeTime(now - 3 * 3_600_000, now)).toBe('3h');
    expect(formatRelativeTime(now - 2 * 86_400_000, now)).toBe('2d');
  });
});

describe('splitSocialLead', () => {
  it('returns lead and rest without losing content', () => {
    const res = splitSocialLead('Short thought.');
    expect(res.lead).toBe('Short thought.');
    expect(res.rest).toBe('');
  });
});

describe('formatMergedHeading', () => {
  it('preserves heading text cleanly', () => {
    expect(formatMergedHeading('Breaking News')).toBeTruthy();
  });
});

describe('safeSetHTML', () => {
  it('strips dangerous script tags and event handlers', async () => {
    const el = document.createElement('div');
    await safeSetHTML(el, '<p onclick="alert(1)">Hello</p><script>alert(2)</script>');
    expect(el.querySelector('script')).toBeNull();
    const p = el.querySelector('p');
    expect(p?.textContent).toBe('Hello');
    expect(p?.getAttribute('onclick')).toBeNull();
  });
});
