import { FirebaseAdapter } from '../adapters/firebase';
import { LocalAdapter } from '../adapters/local';
import type { DataAdapter, Unsubscribe } from '../adapters/types';
import { hashLink } from '../lib/hash';
import {
  applySidebarCollapsed,
  applyTheme,
  readBootConfig,
  writeBootConfig,
} from '../storage/boot';
import { db } from '../storage/db';
import type {
  ActiveView,
  AppMode,
  AuthUser,
  Feed,
  FolderGroup,
  Story,
  SyncStatus,
  ThemeMode,
} from '../types';

const ONE_DAY_MS = 86_400_000;
const THREE_DAYS_MS = 3 * ONE_DAY_MS;
const META_CLOUD_TS = 'cloud_stories_ts';
const META_READ_HASHES = 'read_hashes';

export type MobileTab = 'today' | 'library' | 'bookmarks' | 'audio';

function isStoryRead(link: string, readHashes: Set<string>): boolean {
  if (!link || readHashes.size === 0) return false;
  return readHashes.has(hashLink(link));
}

function shouldUseLocalMode(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('local') === '1';
  } catch {
    return false;
  }
}

class AppStore {
  user = $state<AuthUser | null>(null);
  authReady = $state(false);
  mode = $state<AppMode>('cloud');
  syncStatus = $state<SyncStatus>('hydrating');
  lastSyncedAt = $state<number | null>(null);
  errorMessage = $state('');

  feeds = $state<Feed[]>([]);
  stories = $state<Story[]>([]);
  readHashes = $state<Set<string>>(new Set());
  categoryOrder = $state<string[]>([]);
  todayExcluded = $state<Set<string>>(new Set());

  activeView = $state<ActiveView>('today');
  activeFolder = $state<string | null>(null);
  activeFeedUrl = $state<string | null>(null);
  mobileTab = $state<MobileTab>('today');
  expandedFolders = $state<Set<string>>(new Set());

  sidebarCollapsed = $state(false);
  theme = $state<ThemeMode>('system');

  private adapter: DataAdapter | null = null;
  private feedsUnsub: Unsubscribe | null = null;
  private readStateUnsub: Unsubscribe | null = null;
  private initialized = false;
  private currentUid: string | null = null;
  private storyMap = new Map<string, Story>();

  constructor() {
    const boot = readBootConfig();
    this.theme = boot.theme;
    this.sidebarCollapsed = boot.sidebarCollapsed;
  }

  private feedByUrl = $derived.by(() => {
    const map = new Map<string, Feed>();
    for (const f of this.feeds) {
      map.set(f.url, f);
    }
    return map;
  });

  private feedByName = $derived.by(() => {
    const map = new Map<string, Feed>();
    for (const f of this.feeds) {
      map.set(f.name, f);
    }
    return map;
  });

  private orderedStories = $derived.by(() => {
    return [...this.stories].sort((a, b) => b.publishedAt - a.publishedAt);
  });

  private unreadStories = $derived.by(() => {
    return this.orderedStories.filter((s) => !isStoryRead(s.link, this.readHashes));
  });

  unreadCount = $derived.by(() => {
    return this.unreadStories.filter((s) => !this.todayExcluded.has(s.feedUrl)).length;
  });

  folders = $derived.by<FolderGroup[]>(() => {
    const unreadByFeed = new Map<string, number>();
    for (const s of this.unreadStories) {
      unreadByFeed.set(s.feedUrl, (unreadByFeed.get(s.feedUrl) ?? 0) + 1);
    }

    const groups = new Map<string, Feed[]>();
    for (const f of this.feeds) {
      const folder = f.category || 'General';
      let bucket = groups.get(folder);
      if (!bucket) {
        bucket = [];
        groups.set(folder, bucket);
      }
      bucket.push(f);
    }

    const orderIndex = new Map<string, number>();
    this.categoryOrder.forEach((name, idx) => orderIndex.set(name, idx));

    const names = Array.from(groups.keys()).sort((a, b) => {
      const ai = orderIndex.get(a);
      const bi = orderIndex.get(b);
      if (ai !== undefined && bi !== undefined) return ai - bi;
      if (ai !== undefined) return -1;
      if (bi !== undefined) return 1;
      return a.localeCompare(b);
    });

    return names.map((name) => {
      const feeds = (groups.get(name) ?? []).sort((a, b) => a.name.localeCompare(b.name));
      const feedUnreadCounts: Record<string, number> = {};
      let unreadCount = 0;
      for (const f of feeds) {
        const count = unreadByFeed.get(f.url) ?? 0;
        feedUnreadCounts[f.url] = count;
        unreadCount += count;
      }
      return { name, feeds, unreadCount, feedUnreadCounts };
    });
  });

  visibleStories = $derived.by<Story[]>(() => {
    if (this.activeView === 'today') {
      const cutoff = Date.now() - ONE_DAY_MS;
      const eligible = this.unreadStories.filter((s) => !this.todayExcluded.has(s.feedUrl));
      const last24h = eligible.filter((s) => s.publishedAt >= cutoff);
      return last24h.length > 0 ? last24h : eligible.slice(0, 80);
    }

    if (this.activeView === 'folder' && this.activeFolder) {
      const folderFeedUrls = new Set(
        this.feeds.filter((f) => (f.category || 'General') === this.activeFolder).map((f) => f.url),
      );
      return this.unreadStories.filter(
        (s) => folderFeedUrls.has(s.feedUrl) || s.category === this.activeFolder,
      );
    }

    if (this.activeView === 'feed' && this.activeFeedUrl) {
      return this.unreadStories.filter((s) => s.feedUrl === this.activeFeedUrl);
    }

    return [];
  });

  activeTitle = $derived.by(() => {
    switch (this.activeView) {
      case 'today':
        return 'Today';
      case 'read-later':
        return 'Read Later';
      case 'saved':
        return 'Saved';
      case 'history':
        return 'History';
      case 'listen-later':
        return 'Listen Later';
      case 'podcasts':
        return 'Podcasts';
      case 'folder':
        return this.activeFolder ?? 'Folder';
      case 'feed': {
        const feed = this.activeFeedUrl ? this.feedByUrl.get(this.activeFeedUrl) : undefined;
        return feed?.name ?? 'Feed';
      }
    }
  });

  isPlaceholderView = $derived(
    this.activeView === 'read-later' ||
      this.activeView === 'saved' ||
      this.activeView === 'history' ||
      this.activeView === 'listen-later' ||
      this.activeView === 'podcasts',
  );

  getFavicon(story: Story): string | undefined {
    return this.feedByUrl.get(story.feedUrl)?.favicon ?? this.feedByName.get(story.source)?.favicon;
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    applyTheme(this.theme);
    applySidebarCollapsed(this.sidebarCollapsed);

    // 1. Hydrate local cache immediately for instant first frame before Auth resolves.
    await this.hydrateLocalCache();

    // 2. Choose adapter (local preview/companion vs live read-only Firebase).
    const useLocal = shouldUseLocalMode();
    this.mode = useLocal ? 'local' : 'cloud';
    this.adapter = useLocal ? new LocalAdapter() : new FirebaseAdapter();
    await this.attachAuth();
  }

  async switchToLocalPreview(): Promise<void> {
    this.detachListeners();
    this.adapter?.destroy();
    this.mode = 'local';
    this.errorMessage = '';
    this.adapter = new LocalAdapter();
    await this.attachAuth();
  }

  private async attachAuth(): Promise<void> {
    if (!this.adapter) return;
    this.authReady = false;
    await this.adapter.initAuth((authUser) => {
      this.authReady = true;
      if (authUser) {
        const isSameUser = this.currentUid === authUser.uid;
        this.user = authUser;
        this.errorMessage = '';
        if (!isSameUser) {
          this.currentUid = authUser.uid;
          this.startSync(authUser.uid);
        }
      } else {
        this.detachListeners();
        this.currentUid = null;
        this.user = null;
        this.syncStatus = 'idle';
      }
    });
  }

  private async hydrateLocalCache(): Promise<void> {
    const [cachedFeeds, cachedStories, cachedHashes] = await Promise.all([
      db.getAll<Feed>('feeds'),
      db.getAll<Story>('stories'),
      db.getMeta<string[]>(META_READ_HASHES),
    ]);

    if (cachedFeeds.length > 0) {
      this.feeds = cachedFeeds;
    }
    if (cachedStories.length > 0) {
      this.storyMap.clear();
      for (const s of cachedStories) {
        this.storyMap.set(s.link, s);
      }
      this.stories = cachedStories;
    }
    if (Array.isArray(cachedHashes) && cachedHashes.length > 0) {
      this.readHashes = new Set(cachedHashes);
    }
  }

  private startSync(uid: string): void {
    if (!this.adapter) return;
    this.detachListeners();
    this.syncStatus = 'syncing';

    this.feedsUnsub = this.adapter.subscribeFeeds(
      uid,
      (remoteFeeds) => {
        if (remoteFeeds.length > 0) {
          this.feeds = remoteFeeds;
          void db.replaceAll('feeds', remoteFeeds);
        }
      },
      (err) => {
        this.errorMessage = err.message;
        this.syncStatus = 'error';
      },
    );

    this.readStateUnsub = this.adapter.subscribeReadState(
      uid,
      (state) => {
        const next = new Set(this.readHashes);
        for (const h of state.readHashes) next.add(h);
        for (const url of state.readLinks) next.add(hashLink(url));
        if (next.size !== this.readHashes.size) {
          this.readHashes = next;
          void db.setMeta(META_READ_HASHES, Array.from(next));
        }
      },
      (err) => {
        console.warn('[readState]', err.message);
      },
    );

    void this.adapter
      .loadUiPrefs(uid)
      .then((prefs) => {
        if (!prefs) return;
        this.categoryOrder = prefs.categoryOrder;
        this.todayExcluded = new Set(prefs.todayExcluded);
      })
      .catch((err) => {
        console.warn('[uiPrefs]', err instanceof Error ? err.message : err);
      });

    void this.refresh();
  }

  async refresh(): Promise<void> {
    if (!this.adapter || !this.user) return;
    this.syncStatus = 'syncing';
    this.errorMessage = '';
    try {
      const uid = this.user.uid;
      const storedTs = await db.getMeta<number>(META_CLOUD_TS);
      const fallbackTs = Date.now() - THREE_DAYS_MS;
      const sinceMs = storedTs && storedTs >= fallbackTs ? storedTs : fallbackTs;
      const [remoteFeeds, { stories: incoming, maxFetchedAt }] = await Promise.all([
        this.adapter.fetchFeeds(uid),
        this.adapter.pullCloudStories(uid, sinceMs),
      ]);

      if (remoteFeeds.length > 0) {
        this.feeds = remoteFeeds;
        await db.replaceAll('feeds', remoteFeeds);
      }

      if (incoming.length > 0) {
        for (const s of incoming) {
          const prev = this.storyMap.get(s.link);
          if (!prev || (s.bodyExtracted && !prev.bodyExtracted) || s.fetchedAt >= prev.fetchedAt) {
            this.storyMap.set(s.link, s);
          }
        }
        this.stories = Array.from(this.storyMap.values());
        await db.putMany('stories', incoming);
      }

      if (maxFetchedAt > sinceMs) {
        await db.setMeta(META_CLOUD_TS, maxFetchedAt);
      }

      this.lastSyncedAt = Date.now();
      this.syncStatus = 'synced';
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Refresh failed';
      this.errorMessage = msg;
      this.syncStatus = 'error';
    }
  }

  async signIn(email: string, password: string): Promise<void> {
    if (!this.adapter) return;
    await this.adapter.signIn(email, password);
  }

  async register(email: string, password: string): Promise<void> {
    if (!this.adapter) return;
    await this.adapter.register(email, password);
  }

  async resetPassword(email: string): Promise<void> {
    if (!this.adapter) return;
    await this.adapter.resetPassword(email);
  }

  async signOut(): Promise<void> {
    if (!this.adapter) return;
    await this.adapter.signOut();
  }

  setView(view: ActiveView, target?: string): void {
    this.activeView = view;
    if (view === 'folder') {
      this.activeFolder = target ?? null;
      this.activeFeedUrl = null;
    } else if (view === 'feed') {
      this.activeFeedUrl = target ?? null;
      this.activeFolder = null;
    } else {
      this.activeFolder = null;
      this.activeFeedUrl = null;
    }

    if (view === 'today' || view === 'folder' || view === 'feed') {
      this.mobileTab = 'today';
    } else if (view === 'read-later' || view === 'saved' || view === 'history') {
      this.mobileTab = 'bookmarks';
    } else if (view === 'listen-later' || view === 'podcasts') {
      this.mobileTab = 'audio';
    }
  }

  setMobileTab(tab: MobileTab): void {
    this.mobileTab = tab;
    if (tab === 'today') {
      this.setView('today');
    } else if (tab === 'bookmarks') {
      if (this.activeView !== 'read-later' && this.activeView !== 'saved' && this.activeView !== 'history') {
        this.activeView = 'read-later';
      }
    } else if (tab === 'audio') {
      if (this.activeView !== 'listen-later' && this.activeView !== 'podcasts') {
        this.activeView = 'listen-later';
      }
    }
  }

  toggleFolder(name: string): void {
    const next = new Set(this.expandedFolders);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    this.expandedFolders = next;
  }

  toggleSidebar(): void {
    this.sidebarCollapsed = !this.sidebarCollapsed;
    applySidebarCollapsed(this.sidebarCollapsed);
    writeBootConfig({ theme: this.theme, sidebarCollapsed: this.sidebarCollapsed });
  }

  cycleTheme(): void {
    const order: ThemeMode[] = ['system', 'dark', 'light'];
    const next = order[(order.indexOf(this.theme) + 1) % order.length];
    this.setTheme(next);
  }

  setTheme(mode: ThemeMode): void {
    this.theme = mode;
    applyTheme(mode);
    writeBootConfig({ theme: this.theme, sidebarCollapsed: this.sidebarCollapsed });
  }

  private detachListeners(): void {
    this.feedsUnsub?.();
    this.feedsUnsub = null;
    this.readStateUnsub?.();
    this.readStateUnsub = null;
  }

  destroy(): void {
    this.detachListeners();
    this.adapter?.destroy();
    this.adapter = null;
    this.initialized = false;
  }
}

export const appStore = new AppStore();
