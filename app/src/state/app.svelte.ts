import { tick } from 'svelte';
import { FirebaseAdapter } from '../adapters/firebase';
import { LocalAdapter } from '../adapters/local';
import type { DataAdapter, Unsubscribe } from '../adapters/types';
import {
  cleanNewsletterExcerpt,
  extractBestImageFromHtml,
  fetchAllClientFeeds,
  isClientOnlyFeed,
  isJunkNewsletterImageUrl,
} from '../engine/clientFeeds';
import {
  computeReadingLiftMap,
  READING_WINDOW_MS,
  selectTopStories,
  tallyFromReadingLog,
  TOP_STORIES_ID,
  TOP_STORIES_LIMIT,
  TOP_STORIES_NAME,
  type ReadingLogEntry,
} from '../engine/topStories';
import { feedDocIdFromUrl, isDirectFeedUrl, normalizeFeedInput } from '../lib/feedShortcuts';
import { hashLink, sha256Hex24 } from '../lib/hash';
import { cleanAuthor, getGoogleFaviconUrl, resolveFaviconUrl } from '../lib/sanitize';
import { countWords, isNewsletterStory } from '../lib/tidyArticle';
import { audioStore, parseDurationSeconds } from './audio.svelte';
import {
  applyAppZoom,
  applyBootPrefs,
  applyExcerptLines,
  applyFontFamily,
  applyLineSpacing,
  applyReadingWidth,
  applySidebarCollapsed,
  applySocialExcerptLines,
  applyTextScale,
  applyTheme,
  applyTitleScale,
  defaultBootConfig,
  isDesktopDevice,
  readBootConfig,
  writeBootConfig,
} from '../storage/boot';
import { db } from '../storage/db';
import type {
  ActiveView,
  AppMode,
  AudioProgressEntry,
  AudioTrack,
  AuthUser,
  BucketItem,
  ExcerptLines,
  Feed,
  FolderGroup,
  HistoryItem,
  IntroSkipSeconds,
  LineSpacing,
  PictureMode,
  PodcastEpisode,
  PodcastSearchResult,
  PodcastShow,
  PodcastSortMode,
  ReadingTallyDeviceEntry,
  ReadingWidth,
  ReadStateSnapshot,
  Story,
  SyncStatus,
  TextScale,
  ThemeMode,
  TodaySection,
  UndoToastState,
  VoiceQueueItem,
} from '../types';

const ONE_DAY_MS = 86_400_000;
const TWELVE_HOURS_MS = 12 * 3_600_000;
const THREE_DAYS_MS = 3 * ONE_DAY_MS;
const META_CLOUD_TS = 'cloud_stories_ts';
const META_CLOUD_V = 'cloud_stories_v2';
const META_READ_HASHES = 'read_hashes';
const META_PENDING_READ = 'pending_read_hashes';
const META_PENDING_UNREAD = 'pending_unread_hashes';
const META_AUDIO_PROGRESS = 'audio_progress';
const META_INTRO_SKIP = 'podcast_intro_skip';
const META_READING_LOG = 'brief_reading_log';

function setsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const v of a) {
    if (!b.has(v)) return false;
  }
  return true;
}

function getOrCreateDeviceId(): string {
  try {
    let id = localStorage.getItem('newsreader_device_id');
    if (!id) {
      id = Math.random().toString(36).slice(2, 10);
      localStorage.setItem('newsreader_device_id', id);
    }
    return id;
  } catch {
    return 'device';
  }
}

export type MobileTab = 'today' | 'bookmarks' | 'audio' | 'library';

const LAST_VIEW_KEY = 'brief_last_view_v1';
const VALID_VIEWS = new Set<ActiveView>([
  'today',
  'read-later',
  'saved',
  'history',
  'listen-later',
  'podcasts',
  'folder',
  'feed',
]);
const VALID_MOBILE_TABS = new Set<MobileTab>(['today', 'bookmarks', 'audio', 'library']);

interface PersistedViewState {
  view: ActiveView;
  folder: string | null;
  feedUrl: string | null;
  mobileTab: MobileTab;
}

function readLastView(): PersistedViewState {
  const fallback: PersistedViewState = {
    view: 'today',
    folder: null,
    feedUrl: null,
    mobileTab: 'today',
  };
  try {
    const raw = localStorage.getItem(LAST_VIEW_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedViewState>;
    const candidateView = parsed.view as ActiveView;
    let view: ActiveView = VALID_VIEWS.has(candidateView) ? candidateView : 'today';
    let folder = typeof parsed.folder === 'string' && parsed.folder.trim() ? parsed.folder : null;
    let feedUrl =
      typeof parsed.feedUrl === 'string' && parsed.feedUrl.trim() ? parsed.feedUrl : null;
    if (view === 'folder' && !folder) {
      view = 'today';
      folder = null;
    } else if (view !== 'folder') {
      folder = null;
    }
    if (view === 'feed' && !feedUrl) {
      view = 'today';
      feedUrl = null;
    } else if (view !== 'feed') {
      feedUrl = null;
    }
    const mobileTab: MobileTab =
      parsed.mobileTab && VALID_MOBILE_TABS.has(parsed.mobileTab) && parsed.mobileTab === 'library'
        ? 'library'
        : view === 'read-later' || view === 'saved' || view === 'history'
          ? 'bookmarks'
          : view === 'listen-later' || view === 'podcasts'
            ? 'audio'
            : 'today';
    return { view, folder, feedUrl, mobileTab };
  } catch {
    return fallback;
  }
}

function writeLastView(state: PersistedViewState): void {
  try {
    localStorage.setItem(LAST_VIEW_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'general';
}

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

function toMs(val: string | number | null | undefined): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val) {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

function bucketItemToStory(item: BucketItem): Story {
  const ts = toMs(item.timestamp || item.addedAt);
  const story: Story = {
    id: `b:${item.link}`,
    link: item.link,
    title: item.title || item.link,
    source: item.source,
    feedUrl: item.feedUrl,
    category: '',
    author: cleanAuthor(item.author),
    excerpt: item.excerpt,
    body: item.body,
    bodyExtracted: Boolean(item.body),
    image: item.image,
    audioUrl: '',
    publishedAt: ts,
    fetchedAt: toMs(item.addedAt),
  };
  if (isNewsletterStory(story)) {
    story.excerpt = cleanNewsletterExcerpt(story.excerpt, story.title);
    if (!story.image || isJunkNewsletterImageUrl(story.image)) {
      story.image = story.body ? extractBestImageFromHtml(story.body) : '';
    }
  }
  return story;
}

function historyItemToStory(item: HistoryItem): Story {
  const story: Story = {
    id: `h:${item.link}`,
    link: item.link,
    title: item.title || item.link,
    source: item.source,
    feedUrl: item.feedUrl,
    category: '',
    author: cleanAuthor(item.author),
    excerpt: item.excerpt,
    body: '',
    bodyExtracted: false,
    image: '',
    audioUrl: '',
    publishedAt: item.readAt || toMs(item.timestamp),
    fetchedAt: item.readAt || Date.now(),
  };
  if (isNewsletterStory(story)) {
    story.excerpt = cleanNewsletterExcerpt(story.excerpt, story.title);
  }
  return story;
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
  private pinnedTopLinks = $state<string[]>([]);

  readLaterRaw = $state<BucketItem[]>([]);
  savedRaw = $state<BucketItem[]>([]);
  historyRaw = $state<HistoryItem[]>([]);
  voiceQueueRaw = $state<VoiceQueueItem[]>([]);
  podcastShows = $state<PodcastShow[]>([]);
  private episodesByShow = $state<Record<string, PodcastEpisode[]>>({});

  activeView = $state<ActiveView>('today');
  activeFolder = $state<string | null>(null);
  activeFeedUrl = $state<string | null>(null);
  mobileTab = $state<MobileTab>('today');
  expandedFolders = $state<Set<string>>(new Set());
  selectedPodcastId = $state<string | null>(null);
  podcastSort = $state<PodcastSortMode>('newest');
  showPlayedAudio = $state(false);
  voicePasteOpen = $state(false);
  voiceFeedUrl = $state('');
  voiceFeedLoading = $state(false);
  voiceFeedError = $state('');
  podcastArtCache = $state<Record<string, string>>({});
  introSkipMap = $state<Record<string, number>>({});
  editingFeed = $state<Feed | null>(null);

  sidebarCollapsed = $state(false);
  followingCollapsed = $state(true);
  theme = $state<ThemeMode>('system');
  titleScale = $state<TextScale>('default');
  textScale = $state<TextScale>('default');
  lineSpacing = $state<LineSpacing>('default');
  readingWidth = $state<ReadingWidth>('standard');
  appZoom = $state(110);
  fontFamily = $state('system');
  showSourceIcons = $state(true);
  showImages = $state(true);
  pictureMode = $state<PictureMode>('large');
  excerptLines = $state<ExcerptLines>(4);
  socialExcerptLines = $state<number>(10);
  mergeTitlePreview = $state<boolean>(false);
  sortOrder = $state<'desc' | 'asc'>('asc');
  dedupTitles = $state(true);
  showTopStories = $state(true);
  hideSocialReposts = $state(false);
  defaultPlaybackRate = $state(1);
  readingLogVersion = $state(0);
  autoRefresh = $state(30);
  muteWords = $state<string[]>([]);
  voiceName = $state('en-US-Chirp3-HD-Charon');
  voiceTier = $state<'chirp3' | 'wavenet'>('chirp3');
  voiceAutoMarkRead = $state(true);
  activeJumpSection = $state<string | null>(null);
  settingsOpen = $state(false);
  addFeedOpen = $state(false);
  addPodcastOpen = $state(false);
  addPodcastPrefill = $state<{ query?: string; url?: string } | null>(null);
  searchOpen = $state(false);
  activeStory = $state<Story | null>(null);
  readerQueue = $state<Story[]>([]);
  readerIndex = $state(-1);
  extractingStory = $state(false);
  readerChromeTucked = $state(false);

  canReaderPrev = $derived(this.readerIndex > 0);
  canReaderNext = $derived(
    this.readerIndex >= 0 && this.readerIndex < this.readerQueue.length - 1,
  );
  undoToast = $state<UndoToastState | null>(null);

  private savedScrollTop = 0;
  private lastMobileTabTap: { tab: MobileTab; at: number } | null = null;
  private adapter: DataAdapter | null = null;
  private unsubs: Unsubscribe[] = [];
  private secondaryTimer: ReturnType<typeof setTimeout> | null = null;
  private autoRefreshTimer: ReturnType<typeof setInterval> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private progressSaveTimer: ReturnType<typeof setTimeout> | null = null;
  private readingSaveTimer: ReturnType<typeof setTimeout> | null = null;
  private readingLog = new Map<string, ReadingLogEntry>();
  private cloudReadingTally: Record<string, ReadingTallyDeviceEntry> = {};
  private learnResetAt = 0;
  private deviceId = getOrCreateDeviceId();
  private toastSeq = 0;
  private initialized = false;
  private currentUid: string | null = null;
  private storyMap = new Map<string, Story>();
  private pendingRead = new Set<string>();
  private pendingUnread = new Set<string>();
  private flushingReadOps: Promise<void> | null = null;
  private lastReadSyncAt = 0;

  constructor() {
    const lastView = readLastView();
    this.activeView = lastView.view;
    this.activeFolder = lastView.folder;
    this.activeFeedUrl = lastView.feedUrl;
    this.mobileTab = lastView.mobileTab;

    const boot = readBootConfig();
    this.theme = boot.theme;
    this.sidebarCollapsed = boot.sidebarCollapsed;
    this.followingCollapsed = boot.followingCollapsed;
    this.titleScale = boot.titleScale;
    this.textScale = boot.textScale;
    this.lineSpacing = boot.lineSpacing;
    this.readingWidth = boot.readingWidth;
    this.appZoom = boot.appZoom;
    this.fontFamily = boot.fontFamily;
    this.showSourceIcons = boot.showSourceIcons;
    this.pictureMode = boot.pictureMode;
    this.showImages = boot.pictureMode !== 'off';
    this.excerptLines = boot.excerptLines;
    this.socialExcerptLines = boot.socialExcerptLines;
    this.mergeTitlePreview = boot.mergeTitlePreview;
    this.sortOrder = boot.sortOrder;
    this.dedupTitles = boot.dedupTitles;
    this.showTopStories = boot.showTopStories;
    this.hideSocialReposts = boot.hideSocialReposts;
    this.showPlayedAudio = boot.showPlayedAudio;
    this.defaultPlaybackRate = boot.defaultPlaybackRate;
    this.podcastSort = boot.podcastSort;
  }

  private feedByUrl = $derived.by(() => {
    const map = new Map<string, Feed>();
    for (const f of this.feeds) map.set(f.url, f);
    return map;
  });

  private feedByName = $derived.by(() => {
    const map = new Map<string, Feed>();
    for (const f of this.feeds) map.set(f.name, f);
    return map;
  });

  private readLaterLinks = $derived.by(() => new Set(this.readLaterRaw.map((i) => i.link)));
  private savedLinks = $derived.by(() => new Set(this.savedRaw.map((i) => i.link)));
  private voiceQueueLinks = $derived.by(() => new Set(this.voiceQueueRaw.map((i) => i.link)));

  readLaterItems = $derived.by(() =>
    [...this.readLaterRaw].sort((a, b) => toMs(b.addedAt) - toMs(a.addedAt)),
  );

  savedItems = $derived.by(() =>
    [...this.savedRaw].sort((a, b) => toMs(b.addedAt) - toMs(a.addedAt)),
  );

  historyItems = $derived.by(() =>
    [...this.historyRaw].sort((a, b) => (b.readAt || 0) - (a.readAt || 0)),
  );

  voiceQueueItems = $derived.by(() =>
    [...this.voiceQueueRaw].sort((a, b) => (a.order || 0) - (b.order || 0)),
  );

  podcastEpisodes = $derived.by<PodcastEpisode[]>(() => {
    const list: PodcastEpisode[] = [];
    if (this.selectedPodcastId) {
      list.push(...(this.episodesByShow[this.selectedPodcastId] ?? []));
    } else {
      for (const eps of Object.values(this.episodesByShow)) {
        list.push(...eps);
      }
    }
    if (this.podcastSort === 'oldest') {
      return list.sort((a, b) => a.publishedAt - b.publishedAt);
    }
    if (this.podcastSort === 'by-show') {
      const showTitle = (id: string) =>
        this.podcastShows.find((s) => s.id === id)?.title ?? '';
      return list.sort((a, b) => {
        const cmp = showTitle(a.podcastId).localeCompare(showTitle(b.podcastId));
        if (cmp !== 0) return cmp;
        return b.publishedAt - a.publishedAt;
      });
    }
    return list.sort((a, b) => b.publishedAt - a.publishedAt);
  });

  unplayedVoiceCount = $derived(this.voiceQueueRaw.filter((v) => !v.played).length);

  unplayedPodcastCount = $derived.by(() => {
    let total = 0;
    for (const eps of Object.values(this.episodesByShow)) {
      for (const ep of eps) {
        if (!ep.played) total++;
      }
    }
    return total;
  });

  unplayedCountForShow(showId: string): number {
    return (this.episodesByShow[showId] ?? []).filter((e) => !e.played).length;
  }

  private orderedStories = $derived.by(() =>
    [...this.stories].sort((a, b) =>
      this.sortOrder === 'asc' ? a.publishedAt - b.publishedAt : b.publishedAt - a.publishedAt,
    ),
  );

  private isMuted(story: Story): boolean {
    if (this.hideSocialReposts && story.repostBy) return true;
    if (this.muteWords.length === 0) return false;
    const hay = `${story.title} ${story.excerpt} ${story.source}`.toLowerCase();
    return this.muteWords.some((w) => w && hay.includes(w.toLowerCase()));
  }

  private applyDedup(list: Story[]): Story[] {
    if (!this.dedupTitles) return list;
    const seen = new Set<string>();
    const out: Story[] = [];
    for (const s of list) {
      const norm = s.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .slice(0, 64);
      if (norm.length >= 18) {
        if (seen.has(norm)) continue;
        seen.add(norm);
      }
      out.push(s);
    }
    return out;
  }

  private unreadStories = $derived.by(() =>
    this.orderedStories.filter((s) => !isStoryRead(s.link, this.readHashes) && !this.isMuted(s)),
  );

  unreadCount = $derived.by(() =>
    this.unreadStories.filter((s) => !this.todayExcluded.has(s.feedUrl)).length,
  );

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
      return this.applyDedup(last24h.length > 0 ? last24h : eligible.slice(0, 80));
    }

    if (this.activeView === 'folder' && this.activeFolder) {
      const folderFeedUrls = new Set(
        this.feeds.filter((f) => (f.category || 'General') === this.activeFolder).map((f) => f.url),
      );
      return this.applyDedup(
        this.unreadStories.filter(
          (s) => folderFeedUrls.has(s.feedUrl) || s.category === this.activeFolder,
        ),
      );
    }

    if (this.activeView === 'feed' && this.activeFeedUrl) {
      return this.applyDedup(this.unreadStories.filter((s) => s.feedUrl === this.activeFeedUrl));
    }

    if (this.activeView === 'read-later') {
      return this.readLaterItems.map(bucketItemToStory);
    }

    if (this.activeView === 'saved') {
      return this.savedItems.map(bucketItemToStory);
    }

    if (this.activeView === 'history') {
      return this.historyItems.map(historyItemToStory);
    }

    return [];
  });

  isDurableView = $derived(
    this.activeView === 'read-later' ||
      this.activeView === 'saved' ||
      this.activeView === 'history',
  );

  isAudioView = $derived(
    this.activeView === 'listen-later' || this.activeView === 'podcasts',
  );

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

  isReadLater(link: string): boolean {
    return this.readLaterLinks.has(link);
  }

  isStoryReadLink(link: string): boolean {
    return isStoryRead(link, this.readHashes);
  }

  todaySections = $derived.by<TodaySection[]>(() => {
    if (this.activeView !== 'today') return [];
    void this.readingLogVersion;

    const allStories = this.visibleStories;
    const groups = new Map<string, Story[]>();
    for (const s of allStories) {
      const feed = this.feedByUrl.get(s.feedUrl);
      const folder = (feed?.category || s.category || 'General').trim() || 'General';
      let bucket = groups.get(folder);
      if (!bucket) {
        bucket = [];
        groups.set(folder, bucket);
      }
      bucket.push(s);
    }

    let topStories: Story[] = [];
    let topLinks = new Set<string>();
    if (this.showTopStories && this.pinnedTopLinks.length > 0) {
      const storyByLink = new Map<string, Story>();
      for (const s of allStories) storyByLink.set(s.link, s);
      for (const link of this.pinnedTopLinks) {
        const match = storyByLink.get(link);
        if (match) {
          topStories.push(match);
          topLinks.add(link);
        }
      }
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

    const sections: TodaySection[] = [];
    if (topStories.length > 0) {
      sections.push({
        id: TOP_STORIES_ID,
        name: TOP_STORIES_NAME,
        stories: topStories,
      });
    }
    for (const name of names) {
      const rawStories = groups.get(name) ?? [];
      const stories =
        topLinks.size > 0 ? rawStories.filter((s) => !topLinks.has(s.link)) : rawStories;
      if (stories.length > 0) {
        sections.push({
          id: slugify(name),
          name,
          stories,
        });
      }
    }
    return sections;
  });

  isSaved(link: string): boolean {
    return this.savedLinks.has(link);
  }

  isInVoiceQueue(link: string): boolean {
    return this.voiceQueueLinks.has(link);
  }

  getFavicon(story: Story): string | undefined {
    const feed = this.feedByUrl.get(story.feedUrl) ?? this.feedByName.get(story.source);
    return resolveFaviconUrl(feed?.favicon, story.link, story.feedUrl || feed?.url);
  }

  getFeedCategory(story: Story): string {
    const feed = this.feedByUrl.get(story.feedUrl) ?? this.feedByName.get(story.source);
    return (feed?.category || feed?.folder || story.category || '').trim();
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    applyBootPrefs(this.currentBootConfig());

    audioStore.setOnProgressSave((positions) => this.scheduleSaveAudioProgress(positions));
    audioStore.setOnRateChange((track, rate) => this.handleTrackRateChange(track, rate));
    audioStore.setOnEnded((track) => this.handleTrackEnded(track));

    // 1. Hydrate local cache immediately for instant first frame before Auth resolves.
    await this.hydrateLocalCache();

    // 2. Choose adapter (local preview/companion vs live Firebase).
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

  private currentBootConfig() {
    return {
      prefsVersion: 3,
      theme: this.theme,
      sidebarCollapsed: this.sidebarCollapsed,
      followingCollapsed: this.followingCollapsed,
      titleScale: this.titleScale,
      textScale: this.textScale,
      lineSpacing: this.lineSpacing,
      readingWidth: this.readingWidth,
      appZoom: this.appZoom,
      fontFamily: this.fontFamily,
      showSourceIcons: this.showSourceIcons,
      showImages: this.showImages,
      pictureMode: this.pictureMode,
      excerptLines: this.excerptLines,
      socialExcerptLines: this.socialExcerptLines,
      mergeTitlePreview: this.mergeTitlePreview,
      sortOrder: this.sortOrder,
      dedupTitles: this.dedupTitles,
      showTopStories: this.showTopStories,
      hideSocialReposts: this.hideSocialReposts,
      showPlayedAudio: this.showPlayedAudio,
      defaultPlaybackRate: this.defaultPlaybackRate,
      podcastSort: this.podcastSort,
    };
  }

  private persistBoot(): void {
    writeBootConfig(this.currentBootConfig());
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
    const [
      cachedFeeds,
      cachedStories,
      cachedHashes,
      cachedPendingRead,
      cachedPendingUnread,
      cachedReadLater,
      cachedSaved,
      cachedHistory,
      cachedVoice,
      cachedShows,
      cachedEpisodes,
      cachedProgress,
      cachedIntroSkip,
      cachedReadingLog,
    ] = await Promise.all([
      db.getAll<Feed>('feeds'),
      db.getAll<Story>('stories'),
      db.getMeta<string[]>(META_READ_HASHES),
      db.getMeta<string[]>(META_PENDING_READ),
      db.getMeta<string[]>(META_PENDING_UNREAD),
      db.getAll<BucketItem>('readLater'),
      db.getAll<BucketItem>('saved'),
      db.getAll<HistoryItem>('history'),
      db.getAll<VoiceQueueItem>('voiceQueue'),
      db.getAll<PodcastShow>('podcasts'),
      db.getAll<PodcastEpisode>('podcastEpisodes'),
      db.getMeta<Record<string, AudioProgressEntry>>(META_AUDIO_PROGRESS),
      db.getMeta<Record<string, number>>(META_INTRO_SKIP),
      db.getMeta<[string, ReadingLogEntry][]>(META_READING_LOG),
    ]);

    if (cachedFeeds.length > 0) this.feeds = cachedFeeds;
    if (cachedStories.length > 0) {
      this.storyMap.clear();
      for (const s of cachedStories) this.storyMap.set(s.link, s);
      this.stories = cachedStories;
      if (this.pinnedTopLinks.length === 0) this.recomputeTopStories();
    }
    if (Array.isArray(cachedPendingRead)) {
      this.pendingRead = new Set(cachedPendingRead.filter(Boolean));
    }
    if (Array.isArray(cachedPendingUnread)) {
      this.pendingUnread = new Set(cachedPendingUnread.filter(Boolean));
    }
    if (
      (Array.isArray(cachedHashes) && cachedHashes.length > 0) ||
      this.pendingRead.size > 0
    ) {
      const merged = new Set(Array.isArray(cachedHashes) ? cachedHashes : []);
      for (const h of this.pendingRead) merged.add(h);
      for (const h of this.pendingUnread) merged.delete(h);
      this.readHashes = merged;
    }
    if (cachedReadLater.length > 0) this.readLaterRaw = cachedReadLater;
    if (cachedSaved.length > 0) this.savedRaw = cachedSaved;
    if (cachedHistory.length > 0) this.historyRaw = cachedHistory;
    if (cachedVoice.length > 0) this.voiceQueueRaw = cachedVoice;
    if (cachedShows.length > 0) this.podcastShows = cachedShows;
    if (cachedEpisodes.length > 0) {
      const activeIds = new Set(cachedShows.map((s) => s.id));
      const map: Record<string, PodcastEpisode[]> = {};
      for (const ep of cachedEpisodes) {
        if (activeIds.size > 0 && !activeIds.has(ep.podcastId)) continue;
        if (!map[ep.podcastId]) map[ep.podcastId] = [];
        map[ep.podcastId].push(ep);
      }
      this.episodesByShow = map;
    }
    if (cachedProgress) audioStore.mergeProgress(cachedProgress);
    if (cachedIntroSkip) this.introSkipMap = cachedIntroSkip;
    if (Array.isArray(cachedReadingLog)) {
      for (const row of cachedReadingLog) {
        if (Array.isArray(row) && row.length === 2 && !this.readingLog.has(row[0])) {
          this.readingLog.set(row[0], row[1]);
        }
      }
      this.pruneReadingLog();
      this.readingLogVersion += 1;
    }
  }

  private startSync(uid: string): void {
    if (!this.adapter) return;
    this.detachListeners();
    this.syncStatus = 'syncing';

    this.unsubs.push(
      this.adapter.subscribeFeeds(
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
      ),
    );

    this.unsubs.push(
      this.adapter.subscribeReadState(
        uid,
        (state) => {
          this.applyRemoteReadState(state);
        },
        (err) => console.warn('[readState]', err.message),
      ),
    );
    void this.flushPendingReadOps();

    void this.adapter
      .loadUiPrefs(uid)
      .then((prefs) => {
        if (!prefs) return;
        this.categoryOrder = prefs.categoryOrder;
        this.todayExcluded = new Set(prefs.todayExcluded);
        this.muteWords = Array.isArray(prefs.muteWords) ? prefs.muteWords : [];
        if (typeof prefs.autoRefresh === 'number') {
          this.autoRefresh = prefs.autoRefresh;
          this.resetAutoRefreshTimer();
        }
        if (prefs.readingTally) {
          this.cloudReadingTally = prefs.readingTally;
        }
        if (typeof prefs.learnResetAt === 'number') {
          this.learnResetAt = prefs.learnResetAt;
          this.pruneReadingLog();
        }
        this.readingLogVersion += 1;
      })
      .catch((err) => {
        console.warn('[uiPrefs]', err instanceof Error ? err.message : err);
      });

    void this.adapter
      .loadVoicePrefs(uid)
      .then((vp) => {
        if (!vp) return;
        this.voiceName = vp.voiceName;
        this.voiceTier = vp.voiceTier;
        this.voiceAutoMarkRead = vp.autoMarkRead;
      })
      .catch((err) => {
        console.warn('[voicePrefs]', err instanceof Error ? err.message : err);
      });

    void this.refresh();

    // Defer secondary collection listeners by one macrotask so Today paints first.
    this.secondaryTimer = setTimeout(() => {
      if (!this.adapter || this.currentUid !== uid) return;
      this.attachSecondaryListeners(uid);
    }, 0);
  }

  private attachSecondaryListeners(uid: string): void {
    if (!this.adapter) return;

    this.unsubs.push(
      this.adapter.subscribeBucket(
        uid,
        'readLater',
        (items) => {
          this.readLaterRaw = items;
          void db.replaceAll('readLater', items);
        },
        (err) => console.warn('[readLater]', err.message),
      ),
    );

    this.unsubs.push(
      this.adapter.subscribeBucket(
        uid,
        'saved',
        (items) => {
          this.savedRaw = items;
          void db.replaceAll('saved', items);
        },
        (err) => console.warn('[saved]', err.message),
      ),
    );

    this.unsubs.push(
      this.adapter.subscribeHistory(
        uid,
        (items) => {
          this.historyRaw = items;
          void db.replaceAll('history', items);
        },
        (err) => console.warn('[history]', err.message),
      ),
    );

    this.unsubs.push(
      this.adapter.subscribeVoiceQueue(
        uid,
        (items) => {
          this.voiceQueueRaw = items;
          void db.replaceAll('voiceQueue', items);
        },
        (err) => console.warn('[voiceQueue]', err.message),
      ),
    );

    this.unsubs.push(
      this.adapter.subscribePodcasts(
        uid,
        (shows) => {
          this.podcastShows = shows;
          void db.replaceAll('podcasts', shows);
          const activeIds = new Set(shows.map((s) => s.id));
          const nextEps: Record<string, PodcastEpisode[]> = {};
          let pruned = false;
          for (const [id, eps] of Object.entries(this.episodesByShow)) {
            if (activeIds.has(id)) {
              nextEps[id] = eps;
            } else {
              pruned = true;
            }
          }
          this.episodesByShow = nextEps;
          if (pruned) {
            void db.replaceAll('podcastEpisodes', Object.values(nextEps).flat());
          }
        },
        (podcastId, episodes) => {
          if (episodes.length === 0 && !this.podcastShows.some((s) => s.id === podcastId)) {
            return;
          }
          this.episodesByShow = { ...this.episodesByShow, [podcastId]: episodes };
          if (episodes.length > 0) void db.putMany('podcastEpisodes', episodes);
        },
        (err) => console.warn('[podcasts]', err.message),
      ),
    );

    this.unsubs.push(
      this.adapter.subscribeAudioProgress(
        uid,
        (positions, introSkip) => {
          audioStore.mergeProgress(positions);
          void db.setMeta(META_AUDIO_PROGRESS, audioStore.progressMap);
          if (Object.keys(introSkip).length > 0) {
            this.introSkipMap = { ...this.introSkipMap, ...introSkip };
            void db.setMeta(META_INTRO_SKIP, this.introSkipMap);
          }
        },
        (err) => console.warn('[audioProgress]', err.message),
      ),
    );
  }

  async refresh(): Promise<void> {
    if (!this.adapter || !this.user) return;
    this.syncStatus = 'syncing';
    this.errorMessage = '';
    try {
      const uid = this.user.uid;
      const [storedTs, storedVersion] = await Promise.all([
        db.getMeta<number>(META_CLOUD_TS),
        db.getMeta<number>(META_CLOUD_V),
      ]);
      const fallbackTs = Date.now() - THREE_DAYS_MS;
      const isCold =
        !storedTs ||
        storedVersion !== 2 ||
        Date.now() - storedTs > TWELVE_HOURS_MS;
      const sinceMs = !isCold && storedTs && storedTs >= fallbackTs ? storedTs : fallbackTs;

      const feedsPromise = this.adapter.fetchFeeds(uid);
      const readStatePromise = this.syncReadStateNow(true);
      const cloudPromise = this.adapter.pullCloudStories(uid, sinceMs, isCold);
      const knownFeeds = this.feeds.length > 0 ? this.feeds : await feedsPromise;
      const clientPromise = fetchAllClientFeeds(knownFeeds);

      const [remoteFeeds, { stories: cloudIncoming, maxFetchedAt }, clientIncoming] =
        await Promise.all([feedsPromise, cloudPromise, clientPromise, readStatePromise]);

      if (remoteFeeds.length > 0) {
        this.feeds = remoteFeeds;
        await db.replaceAll('feeds', remoteFeeds);
      }

      // If feeds were initially empty and remoteFeeds includes client-only feeds not yet fetched, pull them now.
      const extraClient =
        knownFeeds.length === 0 && remoteFeeds.some((f) => isClientOnlyFeed(f.url))
          ? await fetchAllClientFeeds(remoteFeeds)
          : [];

      const incoming = [...cloudIncoming, ...clientIncoming, ...extraClient];
      if (incoming.length > 0) {
        for (const s of incoming) {
          const prev = this.storyMap.get(s.link);
          if (!prev || (s.bodyExtracted && !prev.bodyExtracted) || s.fetchedAt >= prev.fetchedAt) {
            this.storyMap.set(s.link, s);
          }
        }
        // Single state assignment so Today never reshuffles mid-refresh.
        this.stories = Array.from(this.storyMap.values());
        await db.putMany('stories', incoming);
      }

      if (maxFetchedAt > 0 && (isCold || maxFetchedAt > sinceMs)) {
        await Promise.all([
          db.setMeta(META_CLOUD_TS, maxFetchedAt),
          db.setMeta(META_CLOUD_V, 2),
        ]);
      } else if (isCold && storedVersion !== 2) {
        await db.setMeta(META_CLOUD_V, 2);
      }

      this.lastSyncedAt = Date.now();
      this.syncStatus = 'synced';
      this.recomputeTopStories();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Refresh failed';
      this.errorMessage = msg;
      this.syncStatus = 'error';
    }
  }

  notify(message: string): void {
    this.showUndo(message, () => {});
  }

  private showUndo(message: string, undo: () => void): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.undoToast = { id: ++this.toastSeq, message, undo };
    this.toastTimer = setTimeout(() => {
      this.undoToast = null;
      this.toastTimer = null;
    }, 5200);
  }

  dismissUndo(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = null;
    this.undoToast = null;
  }

  private pruneReadingLog(): void {
    const cut = Math.max(Date.now() - READING_WINDOW_MS, this.learnResetAt || 0);
    for (const [k, entry] of this.readingLog) {
      if (entry[1] < cut) this.readingLog.delete(k);
    }
  }

  private logReading(story: Story, opened: boolean): void {
    if (!story.link) return;
    const k = hashLink(story.link);
    const prev = this.readingLog.get(k);
    if (opened) {
      if (prev && prev[2]) return;
      this.readingLog.set(k, [story.source || '', Date.now(), 1]);
    } else {
      if (prev) return;
      this.readingLog.set(k, [story.source || '', Date.now(), 0]);
    }
    this.readingLogVersion += 1;
    if (this.readingSaveTimer) clearTimeout(this.readingSaveTimer);
    this.readingSaveTimer = setTimeout(() => {
      this.readingSaveTimer = null;
      this.pruneReadingLog();
      void db.setMeta(META_READING_LOG, Array.from(this.readingLog));
      if (this.adapter && this.user) {
        void this.adapter
          .saveReadingTally(this.user.uid, this.deviceId, tallyFromReadingLog(this.readingLog))
          .catch((err) => console.warn('[readingTally]', err instanceof Error ? err.message : err));
      }
    }, 5000);
  }

  private persistPendingReadOps(): void {
    void Promise.all([
      db.setMeta(META_PENDING_READ, Array.from(this.pendingRead)),
      db.setMeta(META_PENDING_UNREAD, Array.from(this.pendingUnread)),
    ]);
  }

  private enqueueReadOps(hashes: string[], isRead: boolean): void {
    const clean = hashes.filter(Boolean);
    if (clean.length === 0) return;
    if (isRead) {
      for (const h of clean) {
        this.pendingRead.add(h);
        this.pendingUnread.delete(h);
      }
    } else {
      for (const h of clean) {
        this.pendingUnread.add(h);
        this.pendingRead.delete(h);
      }
    }
    this.persistPendingReadOps();
  }

  private applyRemoteReadState(state: ReadStateSnapshot): void {
    if (this.mode !== 'cloud') return;
    const remote = new Set<string>(state.readHashes);
    for (const url of state.readLinks) remote.add(hashLink(url));

    let pendingChanged = false;
    for (const h of this.pendingRead) {
      if (remote.has(h)) {
        this.pendingRead.delete(h);
        pendingChanged = true;
      }
    }
    for (const h of this.pendingUnread) {
      if (!remote.has(h)) {
        this.pendingUnread.delete(h);
        pendingChanged = true;
      }
    }
    if (pendingChanged) this.persistPendingReadOps();

    const next = new Set<string>(remote);
    for (const h of this.pendingRead) next.add(h);
    for (const h of this.pendingUnread) next.delete(h);

    if (!setsEqual(next, this.readHashes)) {
      this.readHashes = next;
      void db.setMeta(META_READ_HASHES, Array.from(next));
    }
  }

  private async flushPendingReadOps(): Promise<void> {
    if (this.mode !== 'cloud' || !this.adapter || !this.user) return;
    if (this.pendingRead.size === 0 && this.pendingUnread.size === 0) return;
    if (this.flushingReadOps) return this.flushingReadOps;

    const uid = this.user.uid;
    const adapter = this.adapter;
    const run = (async () => {
      const toRead = Array.from(this.pendingRead);
      const toUnread = Array.from(this.pendingUnread);
      let changed = false;

      if (toRead.length > 0) {
        try {
          await adapter.markReadHashes(uid, toRead, true);
          for (const h of toRead) {
            if (this.pendingRead.delete(h)) changed = true;
          }
        } catch (err) {
          console.warn('[flushReadOps:read]', err);
        }
      }

      if (toUnread.length > 0) {
        try {
          await adapter.markReadHashes(uid, toUnread, false);
          for (const h of toUnread) {
            if (this.pendingUnread.delete(h)) changed = true;
          }
        } catch (err) {
          console.warn('[flushReadOps:unread]', err);
        }
      }

      if (changed) this.persistPendingReadOps();
    })().finally(() => {
      this.flushingReadOps = null;
    });

    this.flushingReadOps = run;
    return run;
  }

  async syncReadStateNow(force = false): Promise<void> {
    if (this.mode !== 'cloud' || !this.adapter || !this.user) return;
    const now = Date.now();
    const hasPending = this.pendingRead.size > 0 || this.pendingUnread.size > 0;
    if (!force && !hasPending && now - this.lastReadSyncAt < 3000) return;
    this.lastReadSyncAt = now;

    await this.flushPendingReadOps();
    try {
      const state = await this.adapter.fetchReadState(this.user.uid);
      this.applyRemoteReadState(state);
    } catch (err) {
      console.warn('[syncReadState]', err);
    }
  }

  handleAppResume(reason: 'visible' | 'online' = 'visible'): void {
    if (!this.adapter || !this.user || this.mode !== 'cloud') return;
    void this.syncReadStateNow(reason === 'online');
    if (
      this.autoRefresh > 0 &&
      this.syncStatus !== 'syncing' &&
      (!this.lastSyncedAt || Date.now() - this.lastSyncedAt >= this.autoRefresh * 60_000)
    ) {
      void this.refresh();
    }
  }

  async markRead(story: Story, silent = false): Promise<void> {
    if (!this.adapter || !this.user || !story.link) return;
    if (!silent) this.logReading(story, false);
    const h = hashLink(story.link);
    if (this.readHashes.has(h) && !this.pendingRead.has(h) && silent) return;
    const next = new Set(this.readHashes);
    next.add(h);
    this.readHashes = next;
    void db.setMeta(META_READ_HASHES, Array.from(next));
    this.enqueueReadOps([h], true);

    const uid = this.user.uid;
    const histItem: HistoryItem = {
      link: story.link,
      title: story.title,
      source: story.source,
      feedUrl: story.feedUrl,
      excerpt: story.excerpt,
      author: story.author,
      timestamp: story.publishedAt ? new Date(story.publishedAt).toISOString() : null,
      readAt: Date.now(),
    };

    this.historyRaw = [histItem, ...this.historyRaw.filter((i) => i.link !== histItem.link)];
    void db.put('history', histItem);

    try {
      await Promise.all([
        this.flushPendingReadOps(),
        this.adapter.saveHistoryItem(uid, histItem),
      ]);
    } catch (err) {
      console.warn('[markRead]', err);
    }

    if (!silent) {
      this.showUndo('Marked read', () => {
        void this.unmarkRead(story.link, h);
      });
    }
  }

  async toggleStoryRead(story: Story): Promise<void> {
    if (!story.link) return;
    const h = hashLink(story.link);
    if (this.readHashes.has(h)) {
      await this.unmarkRead(story.link, h);
      this.notify('Marked unread');
    } else {
      await this.markRead(story, true);
      this.notify('Marked read');
    }
  }

  async markManyRead(stories: Story[], label?: string): Promise<void> {
    if (!this.adapter || !this.user || stories.length === 0) return;
    const targets = stories.filter((s) => s.link && !isStoryRead(s.link, this.readHashes));
    if (targets.length === 0) return;
    for (const s of targets) this.logReading(s, false);

    const uid = this.user.uid;
    const hashes = targets.map((s) => hashLink(s.link));
    const next = new Set(this.readHashes);
    for (const h of hashes) next.add(h);
    this.readHashes = next;
    void db.setMeta(META_READ_HASHES, Array.from(next));
    this.enqueueReadOps(hashes, true);

    try {
      await this.flushPendingReadOps();
      const now = Date.now();
      // Save history for up to 50 items to stay snappy.
      const histItems: HistoryItem[] = targets.slice(0, 50).map((s) => ({
        link: s.link,
        title: s.title,
        source: s.source,
        feedUrl: s.feedUrl,
        excerpt: s.excerpt,
        author: s.author,
        timestamp: s.publishedAt ? new Date(s.publishedAt).toISOString() : null,
        readAt: now,
      }));
      const histLinks = new Set(histItems.map((i) => i.link));
      this.historyRaw = [...histItems, ...this.historyRaw.filter((i) => !histLinks.has(i.link))];
      void db.putMany('history', histItems);
      await Promise.all(
        histItems.map((item) => this.adapter?.saveHistoryItem(uid, item)),
      );
    } catch (err) {
      console.warn('[markManyRead]', err);
    }

    this.showUndo(label || `Marked ${targets.length} read`, () => {
      void this.unmarkManyRead(hashes);
    });
  }

  private async unmarkManyRead(hashes: string[]): Promise<void> {
    if (!this.adapter || !this.user || hashes.length === 0) return;
    const next = new Set(this.readHashes);
    for (const h of hashes) next.delete(h);
    this.readHashes = next;
    void db.setMeta(META_READ_HASHES, Array.from(next));
    this.enqueueReadOps(hashes, false);
    await this.flushPendingReadOps();
  }

  private async unmarkRead(link: string, hash: string): Promise<void> {
    if (!this.adapter || !this.user) return;
    const next = new Set(this.readHashes);
    next.delete(hash);
    this.readHashes = next;
    void db.setMeta(META_READ_HASHES, Array.from(next));
    this.enqueueReadOps([hash], false);
    this.historyRaw = this.historyRaw.filter((i) => i.link !== link);
    void db.delete('history', link);
    const uid = this.user.uid;
    try {
      await Promise.all([
        this.flushPendingReadOps(),
        this.adapter.deleteHistoryItem(uid, link),
      ]);
    } catch (err) {
      console.warn('[unmarkRead]', err);
    }
  }

  async toggleReadLater(story: Story): Promise<void> {
    if (!this.adapter || !this.user || !story.link) return;
    const uid = this.user.uid;
    if (this.readLaterLinks.has(story.link)) {
      const prev = this.readLaterRaw.find((i) => i.link === story.link);
      this.readLaterRaw = this.readLaterRaw.filter((i) => i.link !== story.link);
      void db.delete('readLater', story.link);
      if (this.activeView === 'read-later' && this.activeStory?.link === story.link) {
        this.closeStory();
      }
      await this.adapter.removeFromBucket(uid, 'readLater', story.link).catch((e) => console.warn(e));
      if (prev) {
        this.showUndo('Removed from Read Later', () => {
          this.readLaterRaw = [prev, ...this.readLaterRaw];
          void db.put('readLater', prev);
          void this.adapter?.addToBucket(uid, 'readLater', prev).catch(() => {});
        });
      }
      return;
    }

    const item: BucketItem = {
      link: story.link,
      title: story.title,
      source: story.source,
      feedUrl: story.feedUrl,
      excerpt: story.excerpt,
      body: story.body,
      author: story.author,
      image: story.image,
      timestamp: story.publishedAt ? new Date(story.publishedAt).toISOString() : null,
      addedAt: new Date().toISOString(),
    };
    this.readLaterRaw = [item, ...this.readLaterRaw];
    void db.put('readLater', item);
    if (!isStoryRead(story.link, this.readHashes)) {
      void this.markRead(story, true);
    }
    await this.adapter.addToBucket(uid, 'readLater', item).catch((e) => console.warn(e));
  }

  async toggleSaved(story: Story): Promise<void> {
    if (!this.adapter || !this.user || !story.link) return;
    const uid = this.user.uid;
    if (this.savedLinks.has(story.link)) {
      const prev = this.savedRaw.find((i) => i.link === story.link);
      this.savedRaw = this.savedRaw.filter((i) => i.link !== story.link);
      void db.delete('saved', story.link);
      if (this.activeView === 'saved' && this.activeStory?.link === story.link) {
        this.closeStory();
      }
      await this.adapter.removeFromBucket(uid, 'saved', story.link).catch((e) => console.warn(e));
      if (prev) {
        this.showUndo('Removed from Saved', () => {
          this.savedRaw = [prev, ...this.savedRaw];
          void db.put('saved', prev);
          void this.adapter?.addToBucket(uid, 'saved', prev).catch(() => {});
        });
      }
      return;
    }

    const item: BucketItem = {
      link: story.link,
      title: story.title,
      source: story.source,
      feedUrl: story.feedUrl,
      excerpt: story.excerpt,
      body: story.body,
      author: story.author,
      image: story.image,
      timestamp: story.publishedAt ? new Date(story.publishedAt).toISOString() : null,
      addedAt: new Date().toISOString(),
    };
    this.savedRaw = [item, ...this.savedRaw];
    void db.put('saved', item);
    if (!isStoryRead(story.link, this.readHashes)) {
      void this.markRead(story, true);
    }
    await this.adapter.addToBucket(uid, 'saved', item).catch((e) => console.warn(e));
  }

  async toggleListenLater(story: Story): Promise<void> {
    if (!this.adapter || !this.user || !story.link) return;
    const uid = this.user.uid;
    const existing = this.voiceQueueRaw.find((v) => v.link === story.link);
    if (existing) {
      await this.removeVoiceItem(existing);
      return;
    }

    const id = await sha256Hex24(story.link);
    const maxOrder = this.voiceQueueRaw.reduce((m, it) => Math.max(m, Number(it.order) || 0), 0);
    const hasNative = /^https?:\/\//i.test(story.audioUrl || '');
    const item: VoiceQueueItem = {
      id,
      link: story.link,
      title: story.title,
      source: story.source,
      feedUrl: story.feedUrl,
      author: story.author,
      excerpt: story.excerpt,
      body: story.body,
      image: story.image,
      order: maxOrder + 1,
      status: hasNative ? 'ready' : 'queued',
      played: false,
      playedAt: null,
      duration: 0,
      durationSec: 0,
      audioUrl: hasNative ? story.audioUrl : '',
      audioSource: hasNative ? 'native' : 'tts',
      errorMsg: '',
      timestamp: story.publishedAt ? new Date(story.publishedAt).toISOString() : null,
      addedAt: new Date().toISOString(),
      updatedAt: Date.now(),
    };

    this.voiceQueueRaw = [...this.voiceQueueRaw, item];
    void db.put('voiceQueue', item);
    await this.adapter.addToVoiceQueue(uid, item).catch((e) => console.warn(e));

    if (!hasNative && this.mode === 'cloud') {
      this.voiceQueueRaw = this.voiceQueueRaw.map((v) =>
        v.link === item.link ? { ...v, status: 'generating' } : v,
      );
      void this.adapter
        .triggerVoiceSynthesize(item, { voiceName: this.voiceName, voiceTier: this.voiceTier })
        .then((res) => {
        if (!res.ok) {
          this.voiceQueueRaw = this.voiceQueueRaw.map((v) =>
            v.link === item.link
              ? { ...v, status: 'error', errorMsg: res.error || 'Voice synthesis failed' }
              : v,
          );
          return;
        }
        if (res.patch) {
          this.voiceQueueRaw = this.voiceQueueRaw.map((v) =>
            v.link === item.link ? { ...v, ...res.patch } : v,
          );
        }
      });
    }
  }

  async loadVoiceFeedUrl(rotate = false): Promise<void> {
    if (!this.adapter || this.mode !== 'cloud') {
      this.voiceFeedError = 'Sign in to use the private podcast RSS feed.';
      return;
    }
    this.voiceFeedLoading = true;
    this.voiceFeedError = '';
    try {
      const res = await this.adapter.getVoiceFeedToken(rotate);
      if (!res.ok || !res.feedUrl) {
        this.voiceFeedError = res.error || 'Could not load podcast RSS link.';
        return;
      }
      this.voiceFeedUrl = res.feedUrl;
    } catch (err) {
      this.voiceFeedError = err instanceof Error ? err.message : 'Could not load podcast RSS link.';
    } finally {
      this.voiceFeedLoading = false;
    }
  }

  async moveVoiceItem(item: VoiceQueueItem, direction: -1 | 1): Promise<void> {
    if (!this.adapter || !this.user) return;
    const ordered = [...this.voiceQueueItems];
    const visible = this.showPlayedAudio ? ordered : ordered.filter((v) => !v.played);
    const visIdx = visible.findIndex((v) => v.link === item.link);
    const targetVisIdx = visIdx + direction;
    if (visIdx === -1 || targetVisIdx < 0 || targetVisIdx >= visible.length) return;
    const target = visible[targetVisIdx];
    const idxA = ordered.findIndex((v) => v.link === item.link);
    const idxB = ordered.findIndex((v) => v.link === target.link);
    if (idxA === -1 || idxB === -1) return;

    const swapped = [...ordered];
    [swapped[idxA], swapped[idxB]] = [swapped[idxB], swapped[idxA]];
    const now = Date.now();
    const reordered = swapped.map((v, i) => ({
      ...v,
      order: i + 1,
      updatedAt: v.order === i + 1 ? v.updatedAt : now,
    }));
    const changed = reordered
      .filter((v, i) => ordered[i].order !== v.order || ordered[i].link !== v.link)
      .map((v) => ({ id: v.id, link: v.link, order: v.order }));

    this.voiceQueueRaw = reordered;
    void db.putMany('voiceQueue', reordered);
    if (changed.length > 0) {
      await this.adapter.reorderVoiceQueue(this.user.uid, changed).catch((e) => console.warn(e));
    }
  }

  async addVoiceUrl(rawUrl: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.adapter || !this.user) {
      return { ok: false, error: 'Sign in required.' };
    }
    const trimmed = rawUrl.trim();
    if (!trimmed) return { ok: false, error: 'Paste an article URL.' };
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      return { ok: false, error: 'Enter a valid http(s) URL.' };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Enter a valid http(s) URL.' };
    }
    const normalizedUrl = parsed.toString();
    if (this.voiceQueueRaw.some((v) => v.link === normalizedUrl)) {
      return { ok: false, error: 'Already in Listen Later.' };
    }

    const host = parsed.hostname.replace(/^www\./i, '');
    let title = host;
    let author = '';
    let body = '';
    let excerpt = '';
    let image = '';
    let audioUrl = '';

    try {
      const ext = await this.adapter.extractArticle(normalizedUrl);
      if (ext.ok) {
        if (ext.title?.trim()) title = ext.title.trim();
        if (ext.byline?.trim()) author = ext.byline.trim();
        if (ext.content?.trim()) {
          body = ext.content;
          excerpt = ext.content
            .replace(/<[^>]*>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 280);
        }
        if (ext.ogImage?.trim()) image = ext.ogImage.trim();
        if (ext.audioUrl?.trim()) audioUrl = ext.audioUrl.trim();
      }
    } catch {
      // Fall back cleanly; synthesizeVoice also extracts server-side.
    }

    const story: Story = {
      id: normalizedUrl,
      title,
      link: normalizedUrl,
      source: host,
      feedUrl: '',
      category: 'Listen Later',
      author,
      excerpt,
      body,
      bodyExtracted: Boolean(body),
      image,
      audioUrl,
      publishedAt: Date.now(),
      fetchedAt: Date.now(),
    };
    await this.toggleListenLater(story);
    return { ok: true };
  }

  async markVoicePlayed(item: VoiceQueueItem, played: boolean): Promise<void> {
    if (!this.adapter || !this.user) return;
    const uid = this.user.uid;
    this.voiceQueueRaw = this.voiceQueueRaw.map((v) =>
      v.link === item.link ? { ...v, played, playedAt: played ? Date.now() : null } : v,
    );
    await this.adapter.markVoiceItemPlayed(uid, item, played).catch((e) => console.warn(e));
    if (played) {
      this.showUndo('Marked played', () => {
        void this.markVoicePlayed(item, false);
      });
    }
  }

  async removeVoiceItem(item: VoiceQueueItem): Promise<void> {
    if (!this.adapter || !this.user) return;
    const uid = this.user.uid;
    this.voiceQueueRaw = this.voiceQueueRaw.filter((v) => v.link !== item.link);
    void db.delete('voiceQueue', item.link);
    await this.adapter.removeVoiceItem(uid, item).catch((e) => console.warn(e));
    this.showUndo('Removed from Listen Later', () => {
      this.voiceQueueRaw = [...this.voiceQueueRaw, item];
      void db.put('voiceQueue', item);
      void this.adapter?.addToVoiceQueue(uid, item).catch(() => {});
    });
  }

  async markEpisodePlayed(ep: PodcastEpisode, played: boolean): Promise<void> {
    if (!this.adapter || !this.user) return;
    const uid = this.user.uid;
    const list = this.episodesByShow[ep.podcastId] ?? [];
    const updated: PodcastEpisode = { ...ep, played, playedAt: played ? Date.now() : null };
    this.episodesByShow = {
      ...this.episodesByShow,
      [ep.podcastId]: list.map((x) => (x.id === ep.id ? updated : x)),
    };
    void db.put('podcastEpisodes', updated);
    await this.adapter
      .setEpisodePlayed(uid, ep.podcastId, ep.id, played)
      .catch((e) => console.warn(e));
    if (played) {
      this.showUndo('Marked played', () => {
        void this.markEpisodePlayed(ep, false);
      });
    }
  }

  playVoiceItem(item: VoiceQueueItem): void {
    const dur = parseDurationSeconds(item.duration, item.durationSec);
    audioStore.togglePlay({
      key: `v:${item.id}`,
      kind: 'voice',
      title: item.title,
      subtitle: item.source || 'Listen Later',
      audioUrl: item.audioUrl,
      artwork: item.image,
      duration: dur,
      link: item.link,
      playbackRate: this.defaultPlaybackRate,
    });
  }

  getPodcastIntroSkip(podcastId: string): IntroSkipSeconds {
    if (!podcastId) return 0;
    const val = Number(this.introSkipMap[podcastId] || 0);
    return val === 15 || val === 30 || val === 60 ? val : 0;
  }

  setPodcastIntroSkip(podcastId: string, sec: number): void {
    if (!podcastId) return;
    const clean: IntroSkipSeconds = sec === 15 || sec === 30 || sec === 60 ? sec : 0;
    this.introSkipMap = { ...this.introSkipMap, [podcastId]: clean };
    void db.setMeta(META_INTRO_SKIP, this.introSkipMap);
    if (this.adapter && this.user) {
      void this.adapter
        .saveIntroSkip(this.user.uid, this.introSkipMap)
        .catch((e) => console.warn('[introSkip]', e));
    }
    this.notify(clean > 0 ? `Intro skip set to ${clean}s` : 'Intro skip turned off');
  }

  playEpisode(ep: PodcastEpisode): void {
    const show = this.podcastShows.find((s) => s.id === ep.podcastId);
    const dur = parseDurationSeconds(ep.duration, ep.durationSec);
    audioStore.togglePlay({
      key: `pd:${ep.podcastId}:${ep.id}`,
      kind: 'podcast',
      title: ep.title,
      subtitle: ep.showTitle || ep.podcastTitle || show?.title || 'Podcast',
      audioUrl: ep.audioUrl,
      artwork: ep.image || show?.artwork || show?.image || '',
      duration: dur,
      link: ep.link,
      podcastId: ep.podcastId,
      episodeId: ep.id,
      introSkip: this.getPodcastIntroSkip(ep.podcastId),
      playbackRate: show?.playbackRate ?? this.defaultPlaybackRate,
    });
  }

  private handleTrackRateChange(track: AudioTrack, rate: number): void {
    if (track.kind !== 'podcast' || !track.podcastId) return;
    const pid = track.podcastId;
    this.podcastShows = this.podcastShows.map((s) =>
      s.id === pid ? { ...s, playbackRate: rate } : s,
    );
    if (this.adapter && this.user) {
      void this.adapter
        .savePodcastPlaybackRate(this.user.uid, pid, rate)
        .catch((e) => console.warn('[playbackRate]', e));
    }
  }

  private pendingArtFetches = new Map<string, Promise<string | null>>();

  async resolvePodcastArt(rawUrl: string): Promise<string | null> {
    if (!rawUrl || !this.adapter) return null;
    if (Object.prototype.hasOwnProperty.call(this.podcastArtCache, rawUrl)) {
      return this.podcastArtCache[rawUrl] || null;
    }
    const existing = this.pendingArtFetches.get(rawUrl);
    if (existing) return existing;
    const promise = this.adapter
      .fetchPodcastArt(rawUrl)
      .then((dataUrl) => {
        this.podcastArtCache = { ...this.podcastArtCache, [rawUrl]: dataUrl || '' };
        this.pendingArtFetches.delete(rawUrl);
        return dataUrl;
      })
      .catch(() => {
        this.podcastArtCache = { ...this.podcastArtCache, [rawUrl]: '' };
        this.pendingArtFetches.delete(rawUrl);
        return null;
      });
    this.pendingArtFetches.set(rawUrl, promise);
    return promise;
  }

  setPodcastSort(mode: PodcastSortMode): void {
    this.podcastSort = mode;
    if (mode === 'by-show') {
      this.selectedPodcastId = null;
    }
    this.persistBoot();
  }

  private scheduleSaveAudioProgress(positions: Record<string, AudioProgressEntry>): void {
    void db.setMeta(META_AUDIO_PROGRESS, positions);
    if (!this.adapter || !this.user) return;
    if (this.progressSaveTimer) clearTimeout(this.progressSaveTimer);
    const uid = this.user.uid;
    this.progressSaveTimer = setTimeout(() => {
      this.progressSaveTimer = null;
      void this.adapter?.saveAudioProgress(uid, positions).catch(() => {});
    }, 4000);
  }

  private handleTrackEnded(track: AudioTrack): void {
    if (track.kind === 'voice') {
      const item = this.voiceQueueRaw.find((v) => v.link === track.link);
      if (item && !item.played) void this.markVoicePlayed(item, true);
      if (this.voiceAutoMarkRead && track.link) {
        const story = this.storyMap.get(track.link);
        if (story && !isStoryRead(story.link, this.readHashes)) {
          void this.markRead(story, true);
        }
      }
    } else if (track.kind === 'podcast' && track.podcastId && track.episodeId) {
      const ep = (this.episodesByShow[track.podcastId] ?? []).find((e) => e.id === track.episodeId);
      if (ep && !ep.played) void this.markEpisodePlayed(ep, true);
      // Continuous playback in displayed order across unplayed episodes.
      const visible = this.podcastEpisodes.filter((e) => !e.played && Boolean(e.audioUrl));
      const idx = visible.findIndex((e) => e.id === track.episodeId);
      if (idx >= 0 && idx + 1 < visible.length) {
        this.playEpisode(visible[idx + 1]);
      }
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
    audioStore.close();
    this.settingsOpen = false;
    await this.adapter.signOut();
  }

  async addFeed(rawUrl: string, title?: string, category?: string): Promise<{ ok: boolean; error?: string; feed?: Feed }> {
    if (!this.adapter || !this.user) return { ok: false, error: 'Sign in required' };
    const { url: normalizedUrl, suggestedTitle } = normalizeFeedInput(rawUrl);
    if (!normalizedUrl) return { ok: false, error: 'Enter a valid feed URL or @handle.' };
    let url = normalizedUrl;
    let discoveredTitle: string | undefined;
    if (!isClientOnlyFeed(normalizedUrl) && !isDirectFeedUrl(normalizedUrl)) {
      const discovered = await this.adapter.discoverFeed(normalizedUrl);
      if (discovered.ok && discovered.url) {
        url = discovered.url;
        discoveredTitle = discovered.title;
      }
    }
    if (this.feeds.some((f) => f.url === url)) {
      return { ok: false, error: 'You are already subscribed to this feed.' };
    }
    const cleanName = (title || '').trim() || discoveredTitle || suggestedTitle || url;
    const cleanCat = (category || '').trim() || 'General';
    const feed: Feed = {
      id: crypto.randomUUID(),
      docId: feedDocIdFromUrl(url),
      url,
      name: cleanName,
      title: cleanName,
      category: cleanCat,
      folder: cleanCat,
      favicon: getGoogleFaviconUrl(url, 64),
      preExtract: true,
    };
    try {
      const saved = await this.adapter.addFeed(this.user.uid, feed);
      this.feeds = [...this.feeds, saved];
      void db.put('feeds', saved);
      this.showUndo(`Added ${saved.name}`, () => {
        void this.deleteFeed(saved);
      });
      if (isClientOnlyFeed(saved.url)) {
        void fetchAllClientFeeds([saved]).then((items) => {
          if (items.length === 0) return;
          for (const s of items) this.storyMap.set(s.link, s);
          this.stories = Array.from(this.storyMap.values());
          void db.putMany('stories', items);
        });
      }
      return { ok: true, feed: saved };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Could not add feed.' };
    }
  }

  openEditFeed(feed: Feed): void {
    this.editingFeed = feed;
    this.addFeedOpen = true;
  }

  async updateFeed(
    original: Feed,
    rawUrl: string,
    title?: string,
    category?: string,
  ): Promise<{ ok: boolean; error?: string; feed?: Feed }> {
    if (!this.adapter || !this.user) return { ok: false, error: 'Sign in required' };
    const { url, suggestedTitle } = normalizeFeedInput(rawUrl);
    if (!url) return { ok: false, error: 'Enter a valid feed URL or @handle.' };
    const oldDocId = original.docId || feedDocIdFromUrl(original.url);
    const newDocId = url === original.url ? oldDocId : feedDocIdFromUrl(url);
    const cleanName = (title || '').trim() || suggestedTitle || url;
    const cleanCat = (category || '').trim() || 'General';
    const nextFeed: Feed = {
      ...original,
      docId: newDocId,
      url,
      name: cleanName,
      title: cleanName,
      category: cleanCat,
      folder: cleanCat,
      favicon:
        url === original.url && original.favicon
          ? original.favicon
          : getGoogleFaviconUrl(url, 64),
    };
    try {
      const saved = await this.adapter.updateFeed(this.user.uid, nextFeed, oldDocId);
      if (url !== original.url) {
        void db.delete('feeds', original.url);
      }
      this.feeds = this.feeds.map((f) => (f.url === original.url ? saved : f));
      void db.put('feeds', saved);
      let touched = false;
      for (const [link, s] of this.storyMap) {
        if (s.feedUrl === original.url) {
          this.storyMap.set(link, {
            ...s,
            feedUrl: saved.url,
            source: saved.name,
            category: saved.category,
          });
          touched = true;
        }
      }
      if (touched) {
        this.stories = Array.from(this.storyMap.values());
      }
      this.notify(`Updated ${saved.name}`);
      return { ok: true, feed: saved };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Could not update feed.' };
    }
  }

  supportsPreExtract(url: string): boolean {
    const u = String(url || '').trim().toLowerCase();
    if (!u || u.startsWith('@')) return false;
    return !/bsky\.app|bsky\.social|today-newsletter-bridge|youtube\.com|youtu\.be/.test(u);
  }

  async toggleFeedPreExtract(feed: Feed): Promise<void> {
    if (!this.adapter || !this.user) return;
    const nextVal = feed.preExtract === false;
    const updated: Feed = { ...feed, preExtract: nextVal };
    this.feeds = this.feeds.map((f) => (f.url === feed.url ? updated : f));
    void db.put('feeds', updated);
    try {
      await this.adapter.updateFeed(this.user.uid, updated);
      this.notify(
        nextVal
          ? `Pre-fetch enabled for ${feed.name}`
          : `Pre-fetch off for ${feed.name}`,
      );
    } catch (err) {
      this.feeds = this.feeds.map((f) => (f.url === feed.url ? feed : f));
      void db.put('feeds', feed);
      this.errorMessage =
        err instanceof Error ? err.message : 'Could not update pre-fetch setting.';
    }
  }

  async deleteFeed(feed: Feed): Promise<void> {
    if (!this.adapter || !this.user) return;
    const docId = feed.docId || feedDocIdFromUrl(feed.url);
    this.feeds = this.feeds.filter((f) => f.url !== feed.url);
    for (const [link, s] of this.storyMap) {
      if (s.feedUrl === feed.url) this.storyMap.delete(link);
    }
    this.stories = Array.from(this.storyMap.values());
    void db.delete('feeds', feed.url);
    if (this.activeView === 'feed' && this.activeFeedUrl === feed.url) {
      this.setView('today');
    }
    await this.adapter.deleteFeed(this.user.uid, docId).catch((e) => console.warn('[deleteFeed]', e));
    this.showUndo(`Removed ${feed.name}`, () => {
      void this.addFeed(feed.url, feed.name, feed.category);
    });
  }

  async importOpmlFeeds(entries: Array<{ url: string; name: string; category: string }>): Promise<number> {
    if (!this.adapter || !this.user) return 0;
    const existing = new Set(this.feeds.map((f) => f.url));
    let added = 0;
    for (const entry of entries) {
      const { url, suggestedTitle } = normalizeFeedInput(entry.url);
      if (!url || existing.has(url)) continue;
      existing.add(url);
      const feed: Feed = {
        id: crypto.randomUUID(),
        docId: feedDocIdFromUrl(url),
        url,
        name: entry.name || suggestedTitle || url,
        title: entry.name || suggestedTitle || url,
        category: entry.category || 'General',
        folder: entry.category || 'General',
        favicon: getGoogleFaviconUrl(url, 64),
        preExtract: true,
      };
      try {
        const saved = await this.adapter.addFeed(this.user.uid, feed);
        this.feeds = [...this.feeds, saved];
        void db.put('feeds', saved);
        added++;
      } catch (err) {
        console.warn('[importOpml]', url, err);
      }
    }
    if (added > 0) this.notify(`Imported ${added} feed${added === 1 ? '' : 's'}`);
    return added;
  }

  async searchPodcasts(
    term: string,
  ): Promise<{ ok: boolean; results?: PodcastSearchResult[]; error?: string }> {
    if (!this.adapter) return { ok: false, error: 'Not ready' };
    return this.adapter.searchPodcasts(term);
  }

  async subscribePodcast(
    feedUrl: string,
  ): Promise<{ ok: boolean; podcast?: PodcastShow; error?: string }> {
    if (!this.adapter) return { ok: false, error: 'Not ready' };
    const res = await this.adapter.subscribePodcast(feedUrl);
    if (res.ok) {
      this.notify(`Subscribed to ${res.podcast?.title || 'podcast'}`);
    }
    return res;
  }

  async refreshPodcasts(force = true): Promise<{ ok: boolean; newEpisodes?: number; error?: string }> {
    if (!this.adapter) return { ok: false, error: 'Not ready' };
    this.syncStatus = 'syncing';
    const res = await this.adapter.refreshPodcasts(this.selectedPodcastId, force);
    this.syncStatus = res.ok ? 'synced' : 'error';
    if (res.ok) {
      const n = res.newEpisodes ?? 0;
      this.notify(n > 0 ? `${n} new episode${n === 1 ? '' : 's'}` : 'Podcasts are up to date');
    } else if (res.error) {
      this.errorMessage = res.error;
    }
    return res;
  }

  async unsubscribePodcast(show: PodcastShow): Promise<void> {
    if (!this.adapter) return;
    const res = await this.adapter.unsubscribePodcast(show.id);
    if (res.ok) {
      if (this.selectedPodcastId === show.id) this.selectedPodcastId = null;
      this.podcastShows = this.podcastShows.filter((s) => s.id !== show.id);
      const nextEps = { ...this.episodesByShow };
      delete nextEps[show.id];
      this.episodesByShow = nextEps;
      void db.delete('podcasts', show.id);
      void db.replaceAll('podcastEpisodes', Object.values(nextEps).flat());
      this.notify(`Unsubscribed from ${show.title}`);
    }
  }

  private getScrollTop(): number {
    if (isDesktopDevice()) {
      return window.scrollY || document.documentElement.scrollTop || 0;
    }
    return document.querySelector<HTMLElement>('.content-scroll')?.scrollTop ?? 0;
  }

  private setScrollTop(y: number, smooth = false): void {
    if (isDesktopDevice()) {
      window.scrollTo({ top: y, behavior: smooth ? 'smooth' : 'auto' });
      return;
    }
    const scroller = document.querySelector<HTMLElement>('.content-scroll');
    if (!scroller) return;
    if (smooth) {
      scroller.scrollTo({ top: y, behavior: 'smooth' });
    } else {
      scroller.scrollTop = y;
    }
  }

  openStory(story: Story, fromQueue = false): void {
    if (!this.activeStory) {
      this.savedScrollTop = this.getScrollTop();
    }
    if (!fromQueue) {
      // Snapshot visual order BEFORE markRead() removes the story from unread lists.
      const list =
        this.activeView === 'today'
          ? this.todaySections.flatMap((s) => s.stories)
          : [...this.visibleStories];
      const idx = list.findIndex((s) => s.link === story.link);
      if (idx >= 0) {
        this.readerQueue = list;
        this.readerIndex = idx;
      } else {
        this.readerQueue = [story];
        this.readerIndex = 0;
      }
    }
    this.activeStory = story;
    this.readerChromeTucked = false;
    if (story.link) this.logReading(story, true);
    if (!this.isDurableView && story.link && !isStoryRead(story.link, this.readHashes)) {
      void this.markRead(story, true);
    }
    this.setScrollTop(0);
    if (
      this.mode === 'cloud' &&
      !story.bodyExtracted &&
      countWords(story.body) < 120 &&
      !isNewsletterStory(story) &&
      !isClientOnlyFeed(story.feedUrl)
    ) {
      void this.extractFullArticle(story);
    }
  }

  navigateReader(delta: -1 | 1): boolean {
    const nextIdx = this.readerIndex + delta;
    if (nextIdx < 0 || nextIdx >= this.readerQueue.length) return false;
    this.readerIndex = nextIdx;
    this.openStory(this.readerQueue[nextIdx], true);
    return true;
  }

  closeStory(): void {
    if (!this.activeStory) return;
    const y = this.savedScrollTop;
    this.activeStory = null;
    this.readerQueue = [];
    this.readerIndex = -1;
    this.extractingStory = false;
    this.readerChromeTucked = false;
    void tick().then(() => {
      this.setScrollTop(y);
      requestAnimationFrame(() => {
        this.setScrollTop(y);
      });
    });
  }

  async extractFullArticle(story: Story): Promise<void> {
    if (!this.adapter || !story.link) return;
    const targetLink = story.link;
    this.extractingStory = true;
    try {
      const rssWords = countWords(story.body);
      const res = await this.adapter.extractArticle(targetLink);
      if (res.ok && res.content && (res.wordCount ?? countWords(res.content)) > rssWords + 40) {
        const updated: Story = {
          ...story,
          body: res.content,
          bodyExtracted: true,
          image: story.image || res.ogImage || '',
        };
        this.storyMap.set(updated.link, updated);
        this.stories = Array.from(this.storyMap.values());
        void db.put('stories', updated);
        const qIdx = this.readerQueue.findIndex((s) => s.link === targetLink);
        if (qIdx >= 0) {
          this.readerQueue[qIdx] = updated;
        }
        if (this.activeStory?.link === targetLink) {
          this.activeStory = updated;
        }
      }
    } finally {
      if (this.activeStory?.link === targetLink) {
        this.extractingStory = false;
      }
    }
  }

  private persistView(): void {
    writeLastView({
      view: this.activeView,
      folder: this.activeFolder,
      feedUrl: this.activeFeedUrl,
      mobileTab: this.mobileTab,
    });
  }

  setView(view: ActiveView, target?: string): void {
    const nextFolder = view === 'folder' ? (target ?? null) : null;
    const nextFeed = view === 'feed' ? (target ?? null) : null;
    if (
      this.activeStory &&
      view === this.activeView &&
      (view !== 'folder' || nextFolder === this.activeFolder) &&
      (view !== 'feed' || nextFeed === this.activeFeedUrl)
    ) {
      this.closeStory();
      return;
    }

    this.activeStory = null;
    this.readerQueue = [];
    this.readerIndex = -1;
    this.extractingStory = false;
    if (view !== 'listen-later') {
      this.voicePasteOpen = false;
    }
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
    }
    if (view === 'today') {
      this.recomputeTopStories();
    } else if (view === 'read-later' || view === 'saved' || view === 'history') {
      this.mobileTab = 'bookmarks';
    } else if (view === 'listen-later' || view === 'podcasts') {
      this.mobileTab = 'audio';
    }
    this.persistView();
    this.setScrollTop(0);
  }

  setMobileTab(tab: MobileTab): void {
    const now = Date.now();
    const isDoubleTap = Boolean(
      this.lastMobileTabTap &&
        this.lastMobileTabTap.tab === tab &&
        now - this.lastMobileTabTap.at <= 380,
    );
    this.lastMobileTabTap = { tab, at: now };

    if (this.searchOpen) {
      this.searchOpen = false;
    }

    if (this.activeStory && tab === this.mobileTab) {
      this.closeStory();
      return;
    }

    this.activeStory = null;
    this.readerQueue = [];
    this.readerIndex = -1;
    this.extractingStory = false;
    this.readerChromeTucked = false;

    if (tab === this.mobileTab) {
      if (tab === 'audio') {
        if (isDoubleTap || this.getScrollTop() <= 60) {
          this.activeView = this.activeView === 'podcasts' ? 'listen-later' : 'podcasts';
          this.persistView();
          this.setScrollTop(0);
        } else {
          this.setScrollTop(0, true);
        }
        return;
      }
      if (tab === 'bookmarks') {
        if (isDoubleTap || this.getScrollTop() <= 60) {
          const order: ActiveView[] = ['read-later', 'saved', 'history'];
          const idx = order.indexOf(this.activeView);
          this.activeView = order[(idx + 1) % order.length];
          this.persistView();
          this.setScrollTop(0);
        } else {
          this.setScrollTop(0, true);
        }
        return;
      }
      if (tab === 'today') {
        if (this.activeView !== 'today') {
          this.setView('today');
        } else {
          this.setScrollTop(0, true);
        }
        return;
      }
      this.setScrollTop(0, true);
      return;
    }

    this.mobileTab = tab;
    if (tab === 'today') {
      this.setView('today');
    } else if (tab === 'bookmarks') {
      if (
        this.activeView !== 'read-later' &&
        this.activeView !== 'saved' &&
        this.activeView !== 'history'
      ) {
        this.activeView = 'read-later';
      }
      this.persistView();
      this.setScrollTop(0);
    } else if (tab === 'audio') {
      if (this.activeView !== 'listen-later' && this.activeView !== 'podcasts') {
        this.activeView = 'listen-later';
      }
      this.persistView();
      this.setScrollTop(0);
    } else {
      this.persistView();
      this.setScrollTop(0);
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
    this.persistBoot();
  }

  toggleFollowingSection(): void {
    this.followingCollapsed = !this.followingCollapsed;
    this.persistBoot();
  }

  cycleTheme(): void {
    const order: ThemeMode[] = ['system', 'dark', 'light'];
    this.setTheme(order[(order.indexOf(this.theme) + 1) % order.length]);
  }

  setTheme(mode: ThemeMode): void {
    this.theme = mode;
    applyTheme(mode);
    this.persistBoot();
  }

  setTitleScale(scale: TextScale): void {
    this.titleScale = scale;
    applyTitleScale(scale);
    this.persistBoot();
  }

  setTextScale(scale: TextScale): void {
    this.textScale = scale;
    applyTextScale(scale);
    this.persistBoot();
  }

  setLineSpacing(spacing: LineSpacing): void {
    this.lineSpacing = spacing;
    applyLineSpacing(spacing);
    this.persistBoot();
  }

  setReadingWidth(width: ReadingWidth): void {
    this.readingWidth = width;
    applyReadingWidth(width);
    this.persistBoot();
  }

  setAppZoom(pct: number): void {
    const clamped = Math.max(100, Math.min(160, Math.round(pct)));
    this.appZoom = clamped;
    applyAppZoom(clamped);
    this.persistBoot();
  }

  setFontFamily(key: string): void {
    this.fontFamily = key;
    applyFontFamily(key);
    this.persistBoot();
  }

  setShowSourceIcons(show: boolean): void {
    this.showSourceIcons = show;
    this.persistBoot();
  }

  setPictureMode(mode: PictureMode): void {
    this.pictureMode = mode;
    this.showImages = mode !== 'off';
    this.persistBoot();
  }

  setShowImages(show: boolean): void {
    this.setPictureMode(show ? 'large' : 'off');
  }

  setExcerptLines(lines: ExcerptLines): void {
    const clamped = Math.max(0, Math.min(10, Math.round(Number(lines) || 0)));
    this.excerptLines = clamped;
    applyExcerptLines(clamped);
    this.persistBoot();
  }

  setSocialExcerptLines(lines: number): void {
    const clamped = Math.max(0, Math.min(15, Math.round(Number(lines) || 0)));
    this.socialExcerptLines = clamped;
    applySocialExcerptLines(clamped);
    this.persistBoot();
  }

  setMergeTitlePreview(enabled: boolean): void {
    this.mergeTitlePreview = Boolean(enabled);
    this.persistBoot();
  }

  setSortOrder(order: 'desc' | 'asc'): void {
    this.sortOrder = order;
    this.persistBoot();
  }

  setDedupTitles(enabled: boolean): void {
    this.dedupTitles = enabled;
    this.persistBoot();
  }

  private recomputeTopStories(): void {
    if (!this.showTopStories) {
      this.pinnedTopLinks = [];
      return;
    }
    const cutoff = Date.now() - ONE_DAY_MS;
    const eligible = this.unreadStories.filter((s) => !this.todayExcluded.has(s.feedUrl));
    const last24h = eligible.filter((s) => s.publishedAt >= cutoff);
    const allStories = this.applyDedup(last24h.length > 0 ? last24h : eligible.slice(0, 80));
    const folders = new Set<string>();
    for (const s of allStories) {
      const feed = this.feedByUrl.get(s.feedUrl);
      folders.add((feed?.category || s.category || 'General').trim() || 'General');
    }
    if (folders.size <= 1 || allStories.length <= TOP_STORIES_LIMIT * 2) {
      this.pinnedTopLinks = [];
      return;
    }
    const liftMap = computeReadingLiftMap(
      this.readingLog,
      this.cloudReadingTally,
      this.deviceId,
      this.learnResetAt,
      this.historyItems,
    );
    const picked = selectTopStories(allStories, liftMap);
    this.pinnedTopLinks = picked.topStories.map((s) => s.link);
  }

  setShowTopStories(enabled: boolean): void {
    this.showTopStories = enabled;
    this.persistBoot();
    if (enabled) {
      this.recomputeTopStories();
    } else {
      this.pinnedTopLinks = [];
    }
  }

  setAutoRefresh(minutes: number): void {
    const clean = [0, 15, 30, 60].includes(minutes) ? minutes : 30;
    this.autoRefresh = clean;
    this.resetAutoRefreshTimer();
    if (this.adapter && this.user) {
      void this.adapter
        .saveUiPrefs(this.user.uid, { autoRefresh: clean })
        .catch((e) => console.warn('[autoRefresh]', e));
    }
  }

  private resetAutoRefreshTimer(): void {
    if (this.autoRefreshTimer) {
      clearInterval(this.autoRefreshTimer);
      this.autoRefreshTimer = null;
    }
    if (this.autoRefresh > 0 && this.user) {
      this.autoRefreshTimer = setInterval(() => {
        if (!document.hidden && this.syncStatus !== 'syncing') {
          void this.refresh();
        }
      }, this.autoRefresh * 60_000);
    }
  }

  addMuteWord(raw: string): void {
    const word = raw.trim();
    if (!word) return;
    if (this.muteWords.some((w) => w.toLowerCase() === word.toLowerCase())) return;
    const next = [...this.muteWords, word];
    this.muteWords = next;
    if (this.adapter && this.user) {
      void this.adapter
        .saveUiPrefs(this.user.uid, { muteWords: next })
        .catch((e) => console.warn('[muteWords]', e));
    }
  }

  removeMuteWord(word: string): void {
    const next = this.muteWords.filter((w) => w !== word);
    this.muteWords = next;
    if (this.adapter && this.user) {
      void this.adapter
        .saveUiPrefs(this.user.uid, { muteWords: next })
        .catch((e) => console.warn('[muteWords]', e));
    }
  }

  moveCategoryOrder(folderName: string, delta: -1 | 1): void {
    const list = this.folders.map((f) => f.name);
    const idx = list.indexOf(folderName);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    this.categoryOrder = list;
    if (this.adapter && this.user) {
      void this.adapter
        .saveUiPrefs(this.user.uid, { categoryOrder: list })
        .catch((err) => console.warn('[uiPrefs]', err instanceof Error ? err.message : err));
    }
  }

  setVoiceName(name: string): void {
    const tier: 'chirp3' | 'wavenet' = name.includes('Wavenet') ? 'wavenet' : 'chirp3';
    this.voiceName = name;
    this.voiceTier = tier;
    if (this.adapter && this.user) {
      void this.adapter
        .saveVoicePrefs(this.user.uid, { voiceName: name, voiceTier: tier })
        .catch((e) => console.warn('[voiceName]', e));
    }
  }

  setVoiceAutoMarkRead(enabled: boolean): void {
    this.voiceAutoMarkRead = enabled;
    if (this.adapter && this.user) {
      void this.adapter
        .saveVoicePrefs(this.user.uid, { autoMarkRead: enabled })
        .catch((e) => console.warn('[voiceAutoMarkRead]', e));
    }
  }

  setHideSocialReposts(hide: boolean): void {
    this.hideSocialReposts = hide;
    this.persistBoot();
  }

  setShowPlayedAudio(show: boolean): void {
    this.showPlayedAudio = show;
    this.persistBoot();
  }

  setDefaultPlaybackRate(rate: number): void {
    const clean = rate === 1.25 || rate === 1.5 || rate === 1.75 || rate === 2 ? rate : 1;
    this.defaultPlaybackRate = clean;
    this.persistBoot();
  }

  resetDisplayDefaults(): void {
    const d = defaultBootConfig();
    this.theme = d.theme;
    this.titleScale = d.titleScale;
    this.textScale = d.textScale;
    this.lineSpacing = d.lineSpacing;
    this.readingWidth = d.readingWidth;
    this.appZoom = d.appZoom;
    this.fontFamily = d.fontFamily;
    this.showSourceIcons = d.showSourceIcons;
    this.pictureMode = d.pictureMode;
    this.showImages = d.pictureMode !== 'off';
    this.excerptLines = d.excerptLines;
    this.socialExcerptLines = d.socialExcerptLines;
    this.mergeTitlePreview = d.mergeTitlePreview;
    this.sortOrder = d.sortOrder;
    this.dedupTitles = d.dedupTitles;
    this.showTopStories = d.showTopStories;
    this.hideSocialReposts = d.hideSocialReposts;
    applyBootPrefs(this.currentBootConfig());
    this.persistBoot();
    this.notify('Display defaults restored');
  }

  openSettings(): void {
    this.settingsOpen = true;
  }

  closeSettings(): void {
    this.settingsOpen = false;
  }

  openAddFeed(): void {
    this.editingFeed = null;
    this.addFeedOpen = true;
  }

  closeAddFeed(): void {
    this.addFeedOpen = false;
    this.editingFeed = null;
  }

  openAddPodcast(prefill?: { query?: string; url?: string }): void {
    this.addPodcastPrefill = prefill ?? null;
    this.addPodcastOpen = true;
  }

  closeAddPodcast(): void {
    this.addPodcastOpen = false;
    this.addPodcastPrefill = null;
  }

  openSearch(): void {
    this.readerChromeTucked = false;
    this.searchOpen = true;
  }

  closeSearch(): void {
    this.searchOpen = false;
  }

  private detachListeners(): void {
    if (this.secondaryTimer) {
      clearTimeout(this.secondaryTimer);
      this.secondaryTimer = null;
    }
    for (const unsub of this.unsubs) unsub();
    this.unsubs = [];
  }

  destroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    if (this.progressSaveTimer) clearTimeout(this.progressSaveTimer);
    if (this.autoRefreshTimer) {
      clearInterval(this.autoRefreshTimer);
      this.autoRefreshTimer = null;
    }
    this.detachListeners();
    this.adapter?.destroy();
    this.adapter = null;
    this.initialized = false;
  }
}

export const appStore = new AppStore();
