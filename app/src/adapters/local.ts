import { db } from '../storage/db';
import { feedDocIdFromUrl } from '../lib/feedShortcuts';
import type {
  AudioProgressEntry,
  AuthUser,
  BucketItem,
  BucketName,
  Feed,
  HistoryItem,
  PodcastEpisode,
  PodcastSearchResult,
  PodcastShow,
  ReadStateSnapshot,
  Story,
  UiPrefsSnapshot,
  VoicePrefsSnapshot,
  VoiceQueueItem,
} from '../types';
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
      title: 'Why running Brief on its own subdomain protects offline caches',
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

function createSampleCollections(now: number) {
  const iso = (ms: number) => new Date(ms).toISOString();
  return {
    readLater: [
      {
        link: 'https://arstechnica.com/example/read-later-deep-dive',
        title: 'Long-form systems architecture read queued for tonight',
        source: 'Ars Technica',
        feedUrl: 'https://feeds.arstechnica.com/arstechnica/index',
        excerpt:
          'Durable Read Later items stay visible across devices even after you mark them read or unsubscribe.',
        body: '',
        author: 'Local Preview',
        image: '',
        timestamp: iso(now - 3 * 3600_000),
        addedAt: iso(now - 3600_000),
      },
    ] as BucketItem[],
    saved: [
      {
        link: 'https://www.theverge.com/example/saved-reference-guide',
        title: 'Permanent reference guide saved in your personal archive',
        source: 'The Verge',
        feedUrl: 'https://www.theverge.com/rss/index.xml',
        excerpt:
          'Saved bookmarks sync directly with Firestore and remain safe beyond 7-day story retention.',
        body: '',
        author: 'Local Preview',
        image: '',
        timestamp: iso(now - 12 * 3600_000),
        addedAt: iso(now - 2 * 3600_000),
      },
    ] as BucketItem[],
    history: [
      {
        link: 'https://feeds.npr.org/example/history-morning-brief',
        title: 'Morning headlines you already opened on another device',
        source: 'NPR News',
        feedUrl: 'https://feeds.npr.org/1001/rss.xml',
        excerpt: 'Lightweight 90-day reading history stays in sync across Brief and Today.',
        author: 'Local Preview',
        timestamp: iso(now - 20 * 3600_000),
        readAt: now - 4 * 3600_000,
      },
    ] as HistoryItem[],
    voiceQueue: [
      {
        id: 'sample_voice_1',
        link: 'https://feeds.bbci.co.uk/example/listen-later-essay',
        title: 'Weekend audio briefing queued for the commute',
        source: 'BBC News',
        feedUrl: 'https://feeds.bbci.co.uk/news/world/rss.xml',
        author: 'Local Preview',
        excerpt:
          'Synthesized Listen Later stories play right in the persistent mini-player with synced resume progress.',
        body: '',
        image: '',
        order: 1,
        status: 'ready',
        played: false,
        playedAt: null,
        duration: 420,
        durationSec: 420,
        audioUrl: '',
        audioSource: 'tts',
        errorMsg: '',
        timestamp: iso(now - 6 * 3600_000),
        addedAt: iso(now - 2 * 3600_000),
        updatedAt: now - 2 * 3600_000,
      },
    ] as VoiceQueueItem[],
    shows: [
      {
        id: 'sample_show_1',
        feedUrl: 'https://feeds.example.com/brief-podcast.xml',
        title: 'The Morning Briefing Show',
        author: 'Sample Network',
        description: 'Daily technology and world news podcast preview.',
        artwork: '',
        image: '',
        playbackRate: 1,
        updatedAt: now - 3600_000,
      },
    ] as PodcastShow[],
    episodes: [
      {
        id: 'sample_ep_1',
        podcastId: 'sample_show_1',
        title: 'Episode 42: Designing calmer daily media apps',
        podcastTitle: 'The Morning Briefing Show',
        showTitle: 'The Morning Briefing Show',
        source: 'The Morning Briefing Show',
        link: 'https://feeds.example.com/brief-podcast/ep-42',
        audioUrl: '',
        description: 'Why calm visual rhythm, zero layout shifts, and fast audio controls matter.',
        excerpt: 'Why calm visual rhythm, zero layout shifts, and fast audio controls matter.',
        image: '',
        duration: 1845,
        durationSec: 1845,
        played: false,
        playedAt: null,
        publishedAt: now - 5 * 3600_000,
      },
    ] as PodcastEpisode[],
  };
}

/**
 * Fully local IndexedDB adapter for offline development, smoke testing,
 * and the future Windows Desktop Companion build target.
 */
export class LocalAdapter implements DataAdapter {
  readonly mode = 'local' as const;
  private seedPromise: Promise<void> | null = null;

  private ensureSeeded(): Promise<void> {
    this.seedPromise ??= (async () => {
      const samples = createSampleCollections(Date.now());
      const [rl, sv, hi, vq, ps, pe] = await Promise.all([
        db.getAll<BucketItem>('readLater'),
        db.getAll<BucketItem>('saved'),
        db.getAll<HistoryItem>('history'),
        db.getAll<VoiceQueueItem>('voiceQueue'),
        db.getAll<PodcastShow>('podcasts'),
        db.getAll<PodcastEpisode>('podcastEpisodes'),
      ]);
      await Promise.all([
        rl.length === 0 ? db.putMany('readLater', samples.readLater) : Promise.resolve(),
        sv.length === 0 ? db.putMany('saved', samples.saved) : Promise.resolve(),
        hi.length === 0 ? db.putMany('history', samples.history) : Promise.resolve(),
        vq.length === 0 ? db.putMany('voiceQueue', samples.voiceQueue) : Promise.resolve(),
        ps.length === 0 ? db.putMany('podcasts', samples.shows) : Promise.resolve(),
        pe.length === 0 ? db.putMany('podcastEpisodes', samples.episodes) : Promise.resolve(),
      ]);
    })();
    return this.seedPromise;
  }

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

  async addFeed(_uid: string, feed: Feed): Promise<Feed> {
    return this.updateFeed(_uid, feed);
  }

  async updateFeed(_uid: string, feed: Feed, oldDocId?: string): Promise<Feed> {
    const docId = feed.docId || feedDocIdFromUrl(feed.url);
    if (oldDocId && oldDocId !== docId) {
      await this.deleteFeed(_uid, oldDocId);
    }
    const saved: Feed = {
      ...feed,
      id: feed.id || crypto.randomUUID(),
      docId,
      category: feed.category || 'General',
      folder: feed.category || 'General',
      preExtract: feed.preExtract !== false,
    };
    await db.put('feeds', saved);
    return saved;
  }

  async deleteFeed(_uid: string, docId: string): Promise<void> {
    const feeds = await db.getAll<Feed>('feeds');
    const match = feeds.find((f) => (f.docId || feedDocIdFromUrl(f.url)) === docId);
    if (match) await db.delete('feeds', match.url);
  }

  async fetchReadState(): Promise<ReadStateSnapshot> {
    return { readHashes: [], readLinks: [], readLaterLinks: [] };
  }

  subscribeReadState(_uid: string, onUpdate: (state: ReadStateSnapshot) => void): Unsubscribe {
    onUpdate({ readHashes: [], readLinks: [], readLaterLinks: [] });
    return () => {};
  }

  async markReadHash(): Promise<void> {}
  async markReadHashes(): Promise<void> {}

  async loadUiPrefs(): Promise<UiPrefsSnapshot | null> {
    const saved = await db.getMeta<{
      autoRefresh?: number;
      muteWords?: string[];
      categoryOrder?: string[];
      readingTally?: Record<string, { at: number; t: Record<string, [number, number]> }>;
    }>('local_ui_prefs');
    return {
      categoryOrder: Array.isArray(saved?.categoryOrder)
        ? saved.categoryOrder
        : ['Technology', 'World'],
      todayExcluded: [],
      muteWords: Array.isArray(saved?.muteWords) ? saved.muteWords : [],
      autoRefresh: typeof saved?.autoRefresh === 'number' ? saved.autoRefresh : 30,
      readingTally: saved?.readingTally,
    };
  }

  async saveUiPrefs(
    _uid: string,
    patch: { autoRefresh?: number; muteWords?: string[]; categoryOrder?: string[] },
  ): Promise<void> {
    const prev = (await db.getMeta<Record<string, unknown>>('local_ui_prefs')) ?? {};
    await db.setMeta('local_ui_prefs', { ...prev, ...patch });
  }

  async saveReadingTally(
    _uid: string,
    deviceId: string,
    tally: Record<string, [number, number]>,
  ): Promise<void> {
    const prev = (await db.getMeta<Record<string, unknown>>('local_ui_prefs')) ?? {};
    const prevTally =
      (prev.readingTally as Record<string, { at: number; t: Record<string, [number, number]> }>) ??
      {};
    await db.setMeta('local_ui_prefs', {
      ...prev,
      readingTally: { ...prevTally, [deviceId]: { at: Date.now(), t: tally } },
    });
  }

  async loadVoicePrefs(): Promise<VoicePrefsSnapshot | null> {
    const saved = await db.getMeta<VoicePrefsSnapshot>('local_voice_prefs');
    return saved ?? { voiceName: 'en-US-Chirp3-HD-Charon', voiceTier: 'chirp3', autoMarkRead: true };
  }

  async saveVoicePrefs(_uid: string, patch: Partial<VoicePrefsSnapshot>): Promise<void> {
    const prev = (await db.getMeta<VoicePrefsSnapshot>('local_voice_prefs')) ?? {
      voiceName: 'en-US-Chirp3-HD-Charon',
      voiceTier: 'chirp3' as const,
      autoMarkRead: true,
    };
    await db.setMeta('local_voice_prefs', { ...prev, ...patch });
  }

  async pullCloudStories(
    _uid: string,
    sinceMs: number,
    _cold = false,
  ): Promise<{ stories: Story[]; maxFetchedAt: number }> {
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

  async discoverFeed(): Promise<{ ok: boolean; url?: string; title?: string; error?: string }> {
    return { ok: false, error: 'Feed autodiscovery requires sign-in.' };
  }

  async extractArticle(): Promise<{ ok: boolean; error?: string }> {
    return { ok: false, error: 'Full-text extraction unavailable in local preview.' };
  }

  subscribeBucket(
    _uid: string,
    bucket: BucketName,
    onUpdate: (items: BucketItem[]) => void,
  ): Unsubscribe {
    void this.ensureSeeded()
      .then(() => db.getAll<BucketItem>(bucket))
      .then(onUpdate);
    return () => {};
  }

  async addToBucket(_uid: string, bucket: BucketName, item: BucketItem): Promise<void> {
    await db.put(bucket, item);
  }

  async removeFromBucket(_uid: string, bucket: BucketName, link: string): Promise<void> {
    await db.delete(bucket, link);
  }

  subscribeHistory(_uid: string, onUpdate: (items: HistoryItem[]) => void): Unsubscribe {
    void this.ensureSeeded()
      .then(() => db.getAll<HistoryItem>('history'))
      .then(onUpdate);
    return () => {};
  }

  async saveHistoryItem(_uid: string, item: HistoryItem): Promise<void> {
    await db.put('history', item);
  }

  async deleteHistoryItem(_uid: string, link: string): Promise<void> {
    await db.delete('history', link);
  }

  subscribeVoiceQueue(_uid: string, onUpdate: (items: VoiceQueueItem[]) => void): Unsubscribe {
    void this.ensureSeeded()
      .then(() => db.getAll<VoiceQueueItem>('voiceQueue'))
      .then(onUpdate);
    return () => {};
  }

  async addToVoiceQueue(_uid: string, item: VoiceQueueItem): Promise<void> {
    await db.put('voiceQueue', item);
  }

  async reorderVoiceQueue(
    _uid: string,
    items: Array<{ id: string; link: string; order: number }>,
  ): Promise<void> {
    const existing = await db.getAll<VoiceQueueItem>('voiceQueue');
    const byLink = new Map(existing.map((it) => [it.link, it]));
    const now = Date.now();
    const updates: VoiceQueueItem[] = [];
    for (const it of items) {
      const cur = byLink.get(it.link);
      if (cur) updates.push({ ...cur, order: it.order, updatedAt: now });
    }
    if (updates.length > 0) await db.putMany('voiceQueue', updates);
  }

  async getVoiceFeedToken(): Promise<{ ok: boolean; feedUrl?: string; error?: string }> {
    return { ok: false, error: 'Sign in to use the private podcast RSS feed.' };
  }

  async markVoiceItemPlayed(_uid: string, item: VoiceQueueItem, played: boolean): Promise<void> {
    await db.put('voiceQueue', {
      ...item,
      played,
      playedAt: played ? Date.now() : null,
      updatedAt: Date.now(),
    });
  }

  async removeVoiceItem(_uid: string, item: VoiceQueueItem): Promise<void> {
    await db.delete('voiceQueue', item.link);
  }

  async triggerVoiceSynthesize(): Promise<{ ok: boolean; error?: string }> {
    return { ok: false, error: 'Voice synthesis unavailable in local preview.' };
  }

  subscribePodcasts(
    _uid: string,
    onShows: (shows: PodcastShow[]) => void,
    onEpisodes: (podcastId: string, episodes: PodcastEpisode[]) => void,
  ): Unsubscribe {
    void this.ensureSeeded().then(async () => {
      const [shows, eps] = await Promise.all([
        db.getAll<PodcastShow>('podcasts'),
        db.getAll<PodcastEpisode>('podcastEpisodes'),
      ]);
      onShows(shows);
      const byShow = new Map<string, PodcastEpisode[]>();
      for (const ep of eps) {
        const list = byShow.get(ep.podcastId) ?? [];
        list.push(ep);
        byShow.set(ep.podcastId, list);
      }
      for (const [id, list] of byShow) {
        onEpisodes(
          id,
          list.sort((a, b) => b.publishedAt - a.publishedAt),
        );
      }
    });
    return () => {};
  }

  async searchPodcasts(): Promise<{ ok: boolean; results?: PodcastSearchResult[]; error?: string }> {
    return { ok: false, error: 'Podcast search unavailable in local preview.' };
  }

  async subscribePodcast(_feedUrl: string): Promise<{ ok: boolean; podcast?: PodcastShow; error?: string }> {
    return { ok: false, error: 'Podcast subscribe unavailable in local preview.' };
  }

  async refreshPodcasts(): Promise<{ ok: boolean; newEpisodes?: number; error?: string }> {
    return { ok: true, newEpisodes: 0 };
  }

  async unsubscribePodcast(podcastId: string): Promise<{ ok: boolean; error?: string }> {
    await db.delete('podcasts', podcastId);
    return { ok: true };
  }

  async savePodcastPlaybackRate(_uid: string, podcastId: string, rate: number): Promise<void> {
    const shows = await db.getAll<PodcastShow>('podcasts');
    const match = shows.find((s) => s.id === podcastId);
    if (match) {
      await db.put('podcasts', { ...match, playbackRate: rate, updatedAt: Date.now() });
    }
  }

  async setEpisodePlayed(
    _uid: string,
    _podcastId: string,
    episodeId: string,
    played: boolean,
  ): Promise<void> {
    const eps = await db.getAll<PodcastEpisode>('podcastEpisodes');
    const match = eps.find((e) => e.id === episodeId);
    if (match) {
      await db.put('podcastEpisodes', { ...match, played, playedAt: played ? Date.now() : null });
    }
  }

  async fetchPodcastArt(): Promise<string | null> {
    return null;
  }

  subscribeAudioProgress(
    _uid: string,
    onUpdate: (positions: Record<string, AudioProgressEntry>, introSkip: Record<string, number>) => void,
  ): Unsubscribe {
    void Promise.all([
      db.getMeta<Record<string, AudioProgressEntry>>('audio_progress'),
      db.getMeta<Record<string, number>>('podcast_intro_skip'),
    ]).then(([p, intro]) => {
      onUpdate(p ?? {}, intro ?? {});
    });
    return () => {};
  }

  async saveAudioProgress(
    _uid: string,
    positions: Record<string, AudioProgressEntry>,
  ): Promise<void> {
    await db.setMeta('audio_progress', positions);
  }

  async saveIntroSkip(_uid: string, introSkip: Record<string, number>): Promise<void> {
    await db.setMeta('podcast_intro_skip', introSkip);
  }

  destroy(): void {}
}
