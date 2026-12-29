export type ThemeMode = 'system' | 'dark' | 'light' | 'sepia';

export type ActiveView =
  | 'today'
  | 'read-later'
  | 'saved'
  | 'history'
  | 'listen-later'
  | 'podcasts'
  | 'folder'
  | 'feed';

export type SyncStatus = 'idle' | 'hydrating' | 'syncing' | 'synced' | 'offline' | 'error';

export type AppMode = 'cloud' | 'local';

export type TextScale = 'default' | 'comfortable';
export type LineSpacing = 'default' | 'relaxed';
export type ReadingWidth = 'narrow' | 'standard' | 'wide';
export type PictureMode = 'off' | 'small' | 'large';
export type ExcerptLines = number;
export type PodcastSortMode = 'newest' | 'oldest' | 'by-show';
export type IntroSkipSeconds = 0 | 15 | 30 | 60;

export interface BootConfig {
  prefsVersion?: number;
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  followingCollapsed: boolean;
  titleScale: TextScale;
  textScale: TextScale;
  lineSpacing: LineSpacing;
  readingWidth: ReadingWidth;
  appZoom: number;
  fontFamily: string;
  showSourceIcons: boolean;
  showImages: boolean;
  pictureMode: PictureMode;
  excerptLines: ExcerptLines;
  socialExcerptLines: number;
  mergeTitlePreview: boolean;
  sortOrder: 'desc' | 'asc';
  dedupTitles: boolean;
  showTopStories: boolean;
  hideSocialReposts: boolean;
  showPlayedAudio: boolean;
  defaultPlaybackRate: number;
  podcastSort: PodcastSortMode;
}

export interface AuthUser {
  uid: string;
  email: string;
}

export interface Feed {
  id: string;
  docId?: string;
  url: string;
  name: string;
  title?: string;
  category: string;
  folder?: string;
  favicon?: string;
  preExtract?: boolean;
}

export interface SocialParent {
  kind: 'quote' | 'reply';
  author: string;
  handle: string;
  avatar?: string;
  text: string;
}

export interface Story {
  id: string;
  link: string;
  title: string;
  source: string;
  feedUrl: string;
  category: string;
  author: string;
  excerpt: string;
  body: string;
  bodyExtracted: boolean;
  image: string;
  audioUrl: string;
  publishedAt: number;
  fetchedAt: number;
  repostBy?: string;
  socialParent?: SocialParent;
}

export interface ReadStateSnapshot {
  readHashes: string[];
  readLinks: string[];
  readLaterLinks: string[];
}

export interface ReadingTallyDeviceEntry {
  at: number;
  t: Record<string, [number, number]>;
}

export interface UiPrefsSnapshot {
  categoryOrder: string[];
  todayExcluded: string[];
  muteWords: string[];
  autoRefresh?: number;
  readingTally?: Record<string, ReadingTallyDeviceEntry>;
  learnResetAt?: number;
}

export interface VoicePrefsSnapshot {
  voiceName: string;
  voiceTier: 'chirp3' | 'wavenet';
  autoMarkRead: boolean;
}

export interface FolderGroup {
  name: string;
  feeds: Feed[];
  unreadCount: number;
  feedUnreadCounts: Record<string, number>;
}

export type BucketName = 'saved' | 'readLater';

export interface BucketItem {
  link: string;
  title: string;
  source: string;
  feedUrl: string;
  excerpt: string;
  body: string;
  author: string;
  image: string;
  timestamp: string | number | null;
  addedAt: string;
}

export interface HistoryItem {
  link: string;
  title: string;
  source: string;
  feedUrl: string;
  excerpt: string;
  author: string;
  timestamp: string | number | null;
  readAt: number;
}

export interface VoiceQueueItem {
  id: string;
  link: string;
  title: string;
  source: string;
  feedUrl: string;
  author: string;
  excerpt: string;
  body: string;
  image: string;
  order: number;
  status: string;
  played: boolean;
  playedAt: number | null;
  duration: number;
  durationSec: number;
  audioUrl: string;
  audioSource: 'tts' | 'native';
  errorMsg: string;
  timestamp: string | number | null;
  addedAt: string;
  updatedAt: number;
}

export interface PodcastShow {
  id: string;
  feedUrl: string;
  title: string;
  author: string;
  description: string;
  artwork: string;
  image: string;
  playbackRate: number;
  updatedAt: number;
}

export interface PodcastEpisode {
  id: string;
  podcastId: string;
  title: string;
  podcastTitle: string;
  showTitle: string;
  source: string;
  link: string;
  audioUrl: string;
  description: string;
  excerpt: string;
  image: string;
  duration: number | string | null;
  durationSec: number;
  played: boolean;
  playedAt: number | null;
  publishedAt: number;
}

export interface AudioProgressEntry {
  pos: number;
  dur: number;
  at: number;
}

export interface AudioTrack {
  key: string;
  kind: 'voice' | 'podcast';
  title: string;
  subtitle: string;
  audioUrl: string;
  artwork: string;
  duration: number;
  link: string;
  podcastId?: string;
  episodeId?: string;
  introSkip?: number;
  playbackRate?: number;
}

export interface TodaySection {
  id: string;
  name: string;
  stories: Story[];
}

export interface PodcastSearchResult {
  title: string;
  author: string;
  feedUrl: string;
  artwork: string;
  genre: string;
  trackCount: number;
}

export type SearchScope = 'all' | 'unread' | 'later' | 'saved' | 'listen' | 'podcasts';

export interface UndoToastState {
  id: number;
  message: string;
  undo: () => void;
}

