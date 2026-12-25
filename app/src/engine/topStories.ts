import type { HistoryItem, ReadingTallyDeviceEntry, Story } from '../types';

export const TOP_STORIES_ID = 'top-stories';
export const TOP_STORIES_NAME = 'Top Stories';
export const TOP_STORIES_LIMIT = 5;
export const READING_WINDOW_MS = 30 * 86_400_000;

export type ReadingLogEntry = [source: string, timestamp: number, opened: 0 | 1];
export type ReadingTallyMap = Record<string, [total: number, opened: number]>;

const MAX_PER_SOURCE_IN_TOP = 2;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'after',
  'about', 'your', 'will', 'have', 'been', 'more', 'than', 'what', 'when', 'where',
  'which', 'while', 'their', 'there', 'they', 'says', 'said', 'could', 'would',
  'should', 'amid', 'new', 'how', 'why', 'are', 'was', 'were', 'has', 'had', 'not',
  'but', 'you', 'our', 'out', 'all', 'its', 'who', 'can', 'now', 'just', 'first',
]);

export function tallyFromReadingLog(log: Map<string, ReadingLogEntry>): ReadingTallyMap {
  const tally: ReadingTallyMap = {};
  for (const [, entry] of log) {
    const src = entry[0];
    if (!src) continue;
    const slot = tally[src] ?? (tally[src] = [0, 0]);
    slot[0] += 1;
    slot[1] += entry[2];
  }
  return tally;
}

/**
 * Computes per-source reading habit lift (0.5x to 2.0x) from this device's 30-day log,
 * synced cloud tallies across devices, and a 30-day Reading History fallback for sources
 * that haven't yet reached a 10+ card tally.
 */
export function computeReadingLiftMap(
  localLog: Map<string, ReadingLogEntry>,
  cloudTally: Record<string, ReadingTallyDeviceEntry>,
  deviceId: string,
  learnResetAt: number,
  historyFallback: HistoryItem[] = [],
): Map<string, number> | null {
  const sum: ReadingTallyMap = {};
  const add = (t: ReadingTallyMap | undefined) => {
    if (!t) return;
    for (const s in t) {
      const pair = t[s];
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const slot = sum[s] ?? (sum[s] = [0, 0]);
      slot[0] += Number(pair[0]) || 0;
      slot[1] += Number(pair[1]) || 0;
    }
  };

  add(tallyFromReadingLog(localLog));
  const cut = Math.max(Date.now() - READING_WINDOW_MS, learnResetAt || 0);
  for (const dev in cloudTally) {
    const entry = cloudTally[dev];
    if (dev !== deviceId && entry && entry.at >= cut) {
      add(entry.t);
    }
  }

  let totalSeen = 0;
  let totalOpened = 0;
  for (const s in sum) {
    totalSeen += sum[s][0];
    totalOpened += sum[s][1];
  }

  const lift = new Map<string, number>();
  if (totalSeen > 0 && totalOpened > 0) {
    const p0 = totalOpened / totalSeen;
    for (const s in sum) {
      const [sn, so] = sum[s];
      if (sn >= 10) {
        lift.set(s, Math.min(2, Math.max(0.5, (so + 1) / (sn * p0 + 1))));
      }
    }
  }

  // Bootstrap from 30-day Reading History so any source you open lifts immediately.
  if (historyFallback.length > 0) {
    const opensBySource = new Map<string, number>();
    for (const item of historyFallback) {
      if (!item.source || (item.readAt && item.readAt < cut)) continue;
      opensBySource.set(item.source, (opensBySource.get(item.source) ?? 0) + 1);
    }
    for (const [src, opens] of opensBySource) {
      if (!lift.has(src) && opens >= 1) {
        lift.set(src, Math.min(1.85, 1 + Math.log2(opens + 1) * 0.22));
      }
    }
  }

  return lift.size > 0 ? lift : null;
}

function titleTokens(title: string): Set<string> {
  const words = (title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return new Set(words);
}

function sharesStoryEvent(a: Set<string>, b: Set<string>): boolean {
  if (a.size < 2 || b.size < 2) return false;
  let shared = 0;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  for (const tok of small) {
    if (big.has(tok)) shared += 1;
  }
  if (shared >= 4) return true;
  const union = a.size + b.size - shared;
  return union > 0 && shared / union >= 0.45;
}

/**
 * Selects up to TOP_STORIES_LIMIT (5) top stories ranked purely by your own reading habits,
 * multi-feed consensus bonus, and recency, with a max-2-per-source diversity cap.
 */
export function selectTopStories(
  stories: Story[],
  liftMap: Map<string, number> | null,
): { topStories: Story[]; topLinks: Set<string> } {
  const tokens = stories.map((s) => titleTokens(s.title));
  const consensusCounts = new Array<number>(stories.length).fill(1);

  for (let i = 0; i < stories.length; i++) {
    const sources = new Set<string>();
    if (stories[i].source) sources.add(stories[i].source);
    for (let j = 0; j < stories.length; j++) {
      if (i === j) continue;
      const otherSrc = stories[j].source;
      if (!otherSrc || sources.has(otherSrc)) continue;
      if (sharesStoryEvent(tokens[i], tokens[j])) {
        sources.add(otherSrc);
      }
    }
    consensusCounts[i] = sources.size;
  }

  const scored = stories.map((story, idx) => {
    const sourceCount = consensusCounts[idx];
    const habitScore = liftMap?.get(story.source) ?? 1.0;
    const consensusBonus = Math.max(0, sourceCount - 1) * 0.35;
    return { story, sourceCount, score: habitScore + consensusBonus };
  });

  scored.sort((a, b) => {
    const diff = b.score - a.score;
    if (Math.abs(diff) > 1e-6) return diff;
    return (b.sourceCount - a.sourceCount) || (b.story.publishedAt - a.story.publishedAt);
  });

  const topStories: Story[] = [];
  const overflow: Story[] = [];
  const perSource = new Map<string, number>();

  for (const item of scored) {
    if (topStories.length >= TOP_STORIES_LIMIT) break;
    const src = item.story.source || '';
    const cnt = perSource.get(src) ?? 0;
    if (src && cnt >= MAX_PER_SOURCE_IN_TOP) {
      overflow.push(item.story);
      continue;
    }
    topStories.push(item.story);
    if (src) perSource.set(src, cnt + 1);
  }

  for (const st of overflow) {
    if (topStories.length >= TOP_STORIES_LIMIT) break;
    topStories.push(st);
  }

  return {
    topStories,
    topLinks: new Set(topStories.map((s) => s.link)),
  };
}
