import { describe, expect, it } from 'vitest';
import {
  computeReadingLiftMap,
  selectTopStories,
  tallyFromReadingLog,
  TOP_STORIES_LIMIT,
  type ReadingLogEntry,
} from './topStories';
import type { Story } from '../types';

function makeStory(id: string, source: string, publishedAt: number, title = `Story ${id}`): Story {
  return {
    id,
    link: `https://example.com/${id}`,
    title,
    source,
    feedUrl: `https://example.com/${id}/feed`,
    category: 'Tech',
    author: '',
    body: '',
    publishedAt,
    excerpt: 'Summary excerpt',
  } as unknown as Story;
}

describe('topStories engine', () => {
  it('tallies reading log entries per source as [total, opened]', () => {
    const now = Date.now();
    const log = new Map<string, ReadingLogEntry>([
      ['a', ['Site A', now - 1000, 1]],
      ['b', ['Site A', now - 2000, 0]],
      ['c', ['Site B', now - 3000, 1]],
    ]);
    const tally = tallyFromReadingLog(log);
    expect(tally['Site A']).toEqual([2, 1]);
    expect(tally['Site B']).toEqual([1, 1]);
  });

  it('returns null reading lift map when there is no history or tally data', () => {
    const lift = computeReadingLiftMap(new Map(), {}, 'dev-1', 0, []);
    expect(lift).toBeNull();
  });

  it('caps selected top stories at TOP_STORIES_LIMIT and returns matching links', () => {
    const now = Date.now();
    const stories = Array.from({ length: 12 }, (_, i) =>
      makeStory(`id-${i}`, `Source ${i}`, now - i * 60_000),
    );
    const { topStories, topLinks } = selectTopStories(stories, null);
    expect(topStories.length).toBeLessThanOrEqual(TOP_STORIES_LIMIT);
    expect(topStories.length).toBeGreaterThan(0);
    expect(topLinks.size).toBe(topStories.length);
  });
});
