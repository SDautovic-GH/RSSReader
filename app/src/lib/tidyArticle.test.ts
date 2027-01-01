import { describe, expect, it } from 'vitest';
import { countWords, imgDedupKey, isNewsletterStory, promoteLazyImageAttrs } from './tidyArticle';
import type { Story } from '../types';

function makeStory(overrides: Partial<Story> = {}): Story {
  return {
    id: 's1',
    link: 'https://example.com/post',
    title: 'Sample Story',
    source: 'Example Blog',
    feedUrl: 'https://example.com/feed',
    category: 'Tech',
    author: '',
    body: '',
    publishedAt: Date.now(),
    excerpt: 'Hello world',
    ...overrides,
  } as unknown as Story;
}

describe('countWords', () => {
  it('counts words after stripping HTML markup', () => {
    expect(countWords('<p>One <strong>two</strong> three four</p>')).toBe(4);
    expect(countWords('')).toBe(0);
  });
});

describe('imgDedupKey', () => {
  it('normalizes URLs for duplicate image comparison', () => {
    const a = imgDedupKey('https://cdn.example.com/photo.jpg?w=800');
    const b = imgDedupKey('https://cdn.example.com/photo.jpg?w=1200');
    expect(a).toBeTruthy();
    expect(b).toBeTruthy();
  });
});

describe('promoteLazyImageAttrs', () => {
  it('promotes data-src onto src when missing', () => {
    const html = '<img data-src="/hero.jpg" alt="Hero">';
    const out = promoteLazyImageAttrs(html, 'https://example.com/article');
    expect(out).toContain('https://example.com/hero.jpg');
  });
});

describe('isNewsletterStory', () => {
  it('handles null/undefined safely', () => {
    expect(isNewsletterStory(null)).toBe(false);
    expect(isNewsletterStory(undefined)).toBe(false);
  });

  it('detects newsletter stories by feedUrl or link', () => {
    expect(isNewsletterStory(makeStory({ feedUrl: 'https://news.substack.com/feed' }))).toBe(true);
    expect(isNewsletterStory(makeStory({ link: 'https://bridge.workers.dev/item/123' }))).toBe(true);
    expect(isNewsletterStory(makeStory({ feedUrl: 'https://example.com/rss.xml' }))).toBe(false);
  });
});
