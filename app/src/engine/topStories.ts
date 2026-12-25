import type { HistoryItem, ReadingTallyDeviceEntry, Story } from '../types';

export const TOP_STORIES_ID = 'top-stories';
export const TOP_STORIES_NAME = 'Top Stories';
export const TOP_STORIES_LIMIT = 5;
export const READING_WINDOW_MS = 30 * 86_400_000;

export type ReadingLogEntry = [source: string, timestamp: number, opened: 0 | 1];
export type ReadingTallyMap = Record<string, [total: number, opened: number]>;

const MAX_PER_SOURCE_IN_TOP = 2;

const MEMO_BASE_RANKS: Record<string, number> = {
  'nytimes.com': 1, 'new york times': 1, nyt: 1,
  'politico.com': 2, politico: 2,
  'washingtonpost.com': 3, 'washington post': 3, wapo: 3,
  'axios.com': 4, axios: 4,
  'wsj.com': 5, 'wall street journal': 5, wsj: 5,
  'thehill.com': 6, 'the hill': 6,
  'apnews.com': 7, 'associated press': 7, 'ap news': 7, ap: 7,
  'nbcnews.com': 8, 'nbc news': 8,
  'bloomberg.com': 9, bloomberg: 9,
  'washingtonsun.com': 10, 'the washington sun': 10,
  'reuters.com': 11, reuters: 11,
  'theguardian.com': 12, 'the guardian': 12, guardian: 12,
  'cbsnews.com': 13, 'cbs news': 13,
  'cnn.com': 14, cnn: 14,
  'nypost.com': 15, 'new york post': 15,
  'ms.now': 16, 'ms now': 16,
  'cnbc.com': 17, cnbc: 17,
  'democracydocket.com': 18, 'democracy docket': 18,
  'foxnews.com': 19, 'fox news': 19,
  'washingtonexaminer.com': 20, 'washington examiner': 20,
  'newrepublic.com': 21, 'new republic': 21,
  'thebulwark.com': 22, 'the bulwark': 22,
  'theatlantic.com': 23, 'the atlantic': 23, atlantic: 23,
  'npr.org': 24, npr: 24,
  'abcnews.com': 25, 'abc news': 25,
  'ft.com': 26, 'financial times': 26, ft: 26,
  'vox.com': 27, vox: 27,
  'propublica.org': 28, propublica: 28,
  'semafor.com': 29, semafor: 29,
  'publicnotice.co': 30, 'public notice': 30,
  'notus.org': 31, notus: 31,
  'meidasnews.com': 32, meidastouch: 32,
  'rollingstone.com': 33, 'rolling stone': 33,
  'talkingpointsmemo.com': 34, 'talking points memo': 34, tpm: 34,
  'thedailybeast.com': 35, 'the daily beast': 35, 'daily beast': 35,
  'newyorker.com': 36, 'new yorker': 36, 'the new yorker': 36,
  'motherjones.com': 37, 'mother jones': 37,
  'justice.gov': 38, 'us department of justice': 38,
  'mediamatters.org': 39, 'media matters for america': 39,
  'paulkrugman.substack.com': 40, 'paul krugman': 40,
  'prospect.org': 41, 'american prospect': 41,
  'gelliottmorris.com': 42, 'strength in numbers': 42,
  'whitehouse.gov': 43, 'the white house': 43,
  'nymag.com': 44, 'new york magazine': 44,
  'latimes.com': 45, 'los angeles times': 45, 'la times': 45,
  'wired.com': 46, wired: 46,
  '404media.co': 47, '404 media': 47,
  'telegraph.co.uk': 48, telegraph: 48,
  'status.news': 49, status: 49,
  'zeteo.com': 50, zeteo: 50,
  'natesilver.net': 51, 'silver bulletin': 51,
  'mediaite.com': 52, mediaite: 52,
  'huffpost.com': 53, huffpost: 53, 'huffington post': 53,
  'texastribune.org': 54, 'the texas tribune': 54, 'texas tribune': 54,
  'newsweek.com': 55, newsweek: 55,
  'maristpoll.marist.edu': 56, 'marist poll': 56,
  'variety.com': 57, variety: 57,
  'ballsandstrikes.org': 58, 'balls and strikes': 58,
  'the-independent.com': 59, 'independent.co.uk': 59, 'the independent': 59,
  'emersoncollegepolling.com': 60, 'emerson polling': 60,
  'thefp.com': 61, 'the free press': 61,
  'donmoynihan.substack.com': 62, 'can we still govern?': 62,
  'missouriindependent.com': 63, 'missouri independent': 63,
  'hollywoodreporter.com': 64, 'the hollywood reporter': 64,
  'suntimes.com': 65, 'chicago sun-times': 65, 'chicago sun times': 65,
  'electionlawblog.org': 66, 'election law blog': 66,
  'inquirer.com': 67, 'the philadelphia inquirer': 67, 'philadelphia inquirer': 67,
  'tmz.com': 68, tmz: 68,
  'bbc.com': 69, 'bbc.co.uk': 69, bbc: 69, 'bbc news': 69,
  'deadline.com': 70, deadline: 70,
  'forbes.com': 71, forbes: 71,
  'gov.ca.gov': 72, 'governor of california': 72,
  'kyivindependent.com': 74, 'the kyiv independent': 74,
  'boltsmag.org': 75, bolts: 75,
  'reason.com': 76, reason: 76,
  'rawstory.com': 77, 'raw story': 77,
  'offmessage.net': 78, 'off message': 78,
  'mercurynews.com': 79, 'mercury news': 79,
  'meidasplus.com': 80, 'meidas+': 80,
  'slowboring.com': 81, 'slow boring': 81,
  'time.com': 82, time: 82, 'time magazine': 82,
  'futurism.com': 83, futurism: 83,
  'gizmodo.com': 84, gizmodo: 84,
  'usatoday.com': 85, 'usa today': 85,
  'pagesix.com': 86, 'page six': 86,
  'slate.com': 87, slate: 87,
  'businessinsider.com': 88, 'business insider': 88,
  'redstate.com': 89, redstate: 89,
  'jpost.com': 90, 'the jerusalem post': 90, 'jerusalem post': 90,
  'stlpr.org': 91, stlpr: 91,
  'hotair.com': 92, 'hot air': 92,
  'thenation.com': 93, 'the nation': 93,
  'poll.qu.edu': 94, 'quinnipiac university poll': 94, quinnipiac: 94,
  'azfamily.com': 95, 'kasw-tv': 95,
  'euronews.com': 96, euronews: 96,
  'aljazeera.com': 97, 'al jazeera': 97,
  'heathercoxrichardson.substack.com': 98, 'letters from an american': 98,
  'taskandpurpose.com': 99, 'task & purpose': 99,
  'kff.org': 100, kff: 100,
};

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'after',
  'about', 'your', 'will', 'have', 'been', 'more', 'than', 'what', 'when', 'where',
  'which', 'while', 'their', 'there', 'they', 'says', 'said', 'could', 'would',
  'should', 'amid', 'new', 'how', 'why', 'are', 'was', 'were', 'has', 'had', 'not',
  'but', 'you', 'our', 'out', 'all', 'its', 'who', 'can', 'now', 'just', 'first',
]);

function checkUrlRank(rawUrl: string | undefined): number | null {
  if (!rawUrl) return null;
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./, '').toLowerCase();
    if (MEMO_BASE_RANKS[host] !== undefined) return MEMO_BASE_RANKS[host];
    const parts = host.split('.');
    for (let i = 1; i < parts.length - 1; i++) {
      const parent = parts.slice(i).join('.');
      if (MEMO_BASE_RANKS[parent] !== undefined) return MEMO_BASE_RANKS[parent];
    }
  } catch {
    // Ignore malformed URLs.
  }
  return null;
}

export function getSourceRank(story: Story): number {
  const fromLink = checkUrlRank(story.link);
  if (fromLink !== null) return fromLink;
  const fromFeed = checkUrlRank(story.feedUrl);
  if (fromFeed !== null) return fromFeed;
  const norm = (story.source || '').trim().toLowerCase();
  if (norm && MEMO_BASE_RANKS[norm] !== undefined) return MEMO_BASE_RANKS[norm];
  return 9999;
}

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
 * Computes per-source reading lift (0.5x to 2.0x) matching Today Build 804's readingLiftMap(),
 * combining this device's 30-day log with synced cloud tallies (and falling back to recent
 * History opens if no tally has accumulated yet).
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

  // Bootstrap from 30-day Reading History for sources not yet covered by a 10+ card tally.
  if (historyFallback.length > 0) {
    const opensBySource = new Map<string, number>();
    for (const item of historyFallback) {
      if (!item.source || (item.readAt && item.readAt < cut)) continue;
      opensBySource.set(item.source, (opensBySource.get(item.source) ?? 0) + 1);
    }
    for (const [src, opens] of opensBySource) {
      if (!lift.has(src) && opens >= 3) {
        lift.set(src, Math.min(1.85, 1 + Math.log2(opens) * 0.25));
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
 * Selects up to TOP_STORIES_LIMIT (5) top stories across all unread Today stories using
 * multi-outlet consensus, Memeorandum authority rank, personal reading lift, and a max-2-per-source cap.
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
    const extraOutlets = Math.max(0, sourceCount - 1);
    const rank = getSourceRank(story);
    const lift = liftMap?.get(story.source);
    const base = rank < 9999 ? rank : lift ? 150 : 9999;
    const effectiveRank = Math.max(1, (lift ? base / lift : base) - extraOutlets * 3);
    return { story, sourceCount, effectiveRank };
  });

  scored.sort(
    (a, b) =>
      ((b.sourceCount > 1 ? 1 : 0) - (a.sourceCount > 1 ? 1 : 0)) ||
      (a.effectiveRank - b.effectiveRank) ||
      (b.sourceCount - a.sourceCount) ||
      (b.story.publishedAt - a.story.publishedAt),
  );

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
