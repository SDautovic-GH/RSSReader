import { db } from '../storage/db';
import type { AuthUser, Feed, ReadStateSnapshot, Story, UiPrefsSnapshot } from '../types';
import type { DataAdapter, Unsubscribe } from './types';

function createSampleFeeds(): Feed[] {
  return [
    {
      id: 'sample_verge',
      url: 'https://www.theverge.com/rss/index.xml',
      name: 'The Verge',
      category: 'Technology',
      preExtract: true,
    },
    {
      id: 'sample_ars',
      url: 'https://feeds.arstechnica.com/arstechnica/index',
      name: 'Ars Technica',
      category: 'Technology',
      preExtract: true,
    },
    {
      id: 'sample_bbc',
      url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
      name: 'BBC News',
      category: 'World',
      preExtract: true,
    },
    {
      id: 'sample_npr',
      url: 'https://feeds.npr.org/1001/rss.xml',
      name: 'NPR News',
      category: 'World',
      preExtract: true,
    },
  ];
}

function createSampleStories(now: number): Story[] {
  const hour = 3600_000;
  return [
    {
      id: 'sample_1',
      link: 'https://arstechnica.com/example/pure-two-pane-preview',
      title: 'A calmer single-column reading deck built with zero legacy CSS baggage',
      source: 'Ars Technica',
      feedUrl: 'https://feeds.arstechnica.com/arstechnica/index',
      category: 'Technology',
      author: 'Local Preview',
      excerpt:
        'Layered CSS tokens, scoped component styles, and one unified Media Card stream keep desktop and mobile rendering crisp without cascade overrides.',
      body: '',
      bodyExtracted: false,
      image: '',
      audioUrl: '',
      publishedAt: now - 45 * 60_000,
      fetchedAt: now - 40 * 60_000,
    },
    {
      id: 'sample_2',
      link: 'https://www.theverge.com/example/dedicated-subdomain-isolation',
      title: 'Why running the v2 preview on its own subdomain protects offline caches',
      source: 'The Verge',
      feedUrl: 'https://www.theverge.com/rss/index.xml',
      category: 'Technology',
      author: 'Local Preview',
      excerpt:
        'Origin isolation keeps Service Workers, IndexedDB stores, and iPhone Home Screen installs cleanly separated from the production reader while validating live data.',
      body: '',
      bodyExtracted: false,
      image: '',
      audioUrl: '',
      publishedAt: now - 2 * hour,
      fetchedAt: now - 2 * hour,
    },
    {
      id: 'sample_3',
      link: 'https://feeds.bbci.co.uk/example/dual-adapter-local-companion',
      title: 'Keeping local desktop companions working via a clean DataAdapter seam',
      source: 'BBC News',
      feedUrl: 'https://feeds.bbci.co.uk/news/world/rss.xml',
      category: 'World',
      author: 'Local Preview',
      excerpt:
        'Isolating Firebase behind a small TypeScript interface lets the web PWA sync with Firestore while local environments run cleanly against IndexedDB.',
      body: '',
      bodyExtracted: false,
      image: '',
      audioUrl: '',
      publishedAt: now - 5 * hour,
      fetchedAt: now - 5 * hour,
    },
    {
      id: 'sample_4',
      link: 'https://feeds.npr.org/example/oled-contrast-tokens',
      title: 'Unified neutral dark surfaces on desktop paired with pure OLED black on mobile',
      source: 'NPR News',
      feedUrl: 'https://feeds.npr.org/1001/rss.xml',
      category: 'World',
      author: 'Local Preview',
      excerpt:
        'Native color-scheme and light-dark tokens eliminate theme flicker while keeping story dividers subtle and link contrast comfortably legible.',
      body: '',
      bodyExtracted: false,
      image: '',
      audioUrl: '',
      publishedAt: now - 8 * hour,
      fetchedAt: now - 8 * hour,
    },
  ];
}

/**
 * Fully local IndexedDB adapter for offline development, smoke testing,
 * and the future Windows Desktop Companion build target.
 */
export class LocalAdapter implements DataAdapter {
  readonly mode = 'local' as const;

  async initAuth(onChange: (user: AuthUser | null) => void): Promise<void> {
    onChange({ uid: 'local-preview', email: 'Local Preview' });
  }

  async signIn(): Promise<void> {}
  async register(): Promise<void> {}
  async resetPassword(): Promise<void> {}
  async signOut(): Promise<void> {}

  async fetchFeeds(): Promise<Feed[]> {
    let feeds = await db.getAll<Feed>('feeds');
    if (feeds.length === 0) {
      feeds = createSampleFeeds();
      await db.putMany('feeds', feeds);
    }
    return feeds;
  }

  subscribeFeeds(_uid: string, onUpdate: (feeds: Feed[]) => void): Unsubscribe {
    void this.fetchFeeds().then(onUpdate);
    return () => {};
  }

  subscribeReadState(_uid: string, onUpdate: (state: ReadStateSnapshot) => void): Unsubscribe {
    onUpdate({ readHashes: [], readLinks: [], readLaterLinks: [] });
    return () => {};
  }

  async loadUiPrefs(): Promise<UiPrefsSnapshot | null> {
    return { categoryOrder: ['Technology', 'World'], todayExcluded: [], muteWords: [] };
  }

  async pullCloudStories(_uid: string, sinceMs: number): Promise<{ stories: Story[]; maxFetchedAt: number }> {
    const existing = await db.getAll<Story>('stories');
    if (existing.length > 0) {
      const maxFetchedAt = existing.reduce((max, s) => Math.max(max, s.fetchedAt), sinceMs);
      return { stories: existing, maxFetchedAt };
    }
    const now = Date.now();
    const samples = createSampleStories(now);
    await db.putMany('stories', samples);
    return { stories: samples, maxFetchedAt: now };
  }

  destroy(): void {}
}
