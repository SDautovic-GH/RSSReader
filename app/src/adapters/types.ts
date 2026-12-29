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

export type Unsubscribe = () => void;

export interface DataAdapter {
  readonly mode: 'cloud' | 'local';
  initAuth(onChange: (user: AuthUser | null) => void): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  register(email: string, password: string): Promise<void>;
  resetPassword(email: string): Promise<void>;
  signOut(): Promise<void>;
  fetchFeeds(uid: string): Promise<Feed[]>;
  subscribeFeeds(uid: string, onUpdate: (feeds: Feed[]) => void, onError?: (err: Error) => void): Unsubscribe;
  addFeed(uid: string, feed: Feed): Promise<Feed>;
  updateFeed(uid: string, feed: Feed, oldDocId?: string): Promise<Feed>;
  deleteFeed(uid: string, docId: string): Promise<void>;
  fetchReadState(uid: string): Promise<ReadStateSnapshot>;
  subscribeReadState(
    uid: string,
    onUpdate: (state: ReadStateSnapshot) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe;
  markReadHash(uid: string, hash: string, isRead: boolean): Promise<void>;
  markReadHashes(uid: string, hashes: string[], isRead: boolean): Promise<void>;
  loadUiPrefs(uid: string): Promise<UiPrefsSnapshot | null>;
  saveUiPrefs(
    uid: string,
    patch: { autoRefresh?: number; muteWords?: string[]; categoryOrder?: string[] },
  ): Promise<void>;
  saveReadingTally(
    uid: string,
    deviceId: string,
    tally: Record<string, [number, number]>,
  ): Promise<void>;
  loadVoicePrefs(uid: string): Promise<VoicePrefsSnapshot | null>;
  saveVoicePrefs(uid: string, patch: Partial<VoicePrefsSnapshot>): Promise<void>;
  pullCloudStories(
    uid: string,
    sinceMs: number,
    cold?: boolean,
  ): Promise<{ stories: Story[]; maxFetchedAt: number }>;
  discoverFeed(
    url: string,
  ): Promise<{ ok: boolean; url?: string; title?: string; error?: string }>;
  extractArticle(url: string): Promise<{
    ok: boolean;
    title?: string;
    byline?: string;
    content?: string;
    wordCount?: number;
    ogImage?: string;
    audioUrl?: string;
    error?: string;
  }>;
  subscribeBucket(
    uid: string,
    bucket: BucketName,
    onUpdate: (items: BucketItem[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe;
  addToBucket(uid: string, bucket: BucketName, item: BucketItem): Promise<void>;
  removeFromBucket(uid: string, bucket: BucketName, link: string): Promise<void>;
  subscribeHistory(
    uid: string,
    onUpdate: (items: HistoryItem[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe;
  saveHistoryItem(uid: string, item: HistoryItem): Promise<void>;
  deleteHistoryItem(uid: string, link: string): Promise<void>;
  subscribeVoiceQueue(
    uid: string,
    onUpdate: (items: VoiceQueueItem[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe;
  addToVoiceQueue(uid: string, item: VoiceQueueItem): Promise<void>;
  reorderVoiceQueue(
    uid: string,
    items: Array<{ id: string; link: string; order: number }>,
  ): Promise<void>;
  markVoiceItemPlayed(uid: string, item: VoiceQueueItem, played: boolean): Promise<void>;
  removeVoiceItem(uid: string, item: VoiceQueueItem): Promise<void>;
  getVoiceFeedToken(rotate?: boolean): Promise<{ ok: boolean; feedUrl?: string; error?: string }>;
  triggerVoiceSynthesize(
    item: VoiceQueueItem,
    voicePrefs?: Partial<VoicePrefsSnapshot>,
  ): Promise<{ ok: boolean; error?: string; patch?: Partial<VoiceQueueItem> }>;
  subscribePodcasts(
    uid: string,
    onShows: (shows: PodcastShow[]) => void,
    onEpisodes: (podcastId: string, episodes: PodcastEpisode[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe;
  searchPodcasts(term: string): Promise<{ ok: boolean; results?: PodcastSearchResult[]; error?: string }>;
  subscribePodcast(feedUrl: string): Promise<{ ok: boolean; podcast?: PodcastShow; error?: string }>;
  refreshPodcasts(podcastId?: string | null, force?: boolean): Promise<{ ok: boolean; newEpisodes?: number; error?: string }>;
  unsubscribePodcast(podcastId: string): Promise<{ ok: boolean; error?: string }>;
  savePodcastPlaybackRate(uid: string, podcastId: string, rate: number): Promise<void>;
  setEpisodePlayed(uid: string, podcastId: string, episodeId: string, played: boolean): Promise<void>;
  fetchPodcastArt(url: string): Promise<string | null>;
  subscribeAudioProgress(
    uid: string,
    onUpdate: (positions: Record<string, AudioProgressEntry>, introSkip: Record<string, number>) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe;
  saveAudioProgress(uid: string, positions: Record<string, AudioProgressEntry>): Promise<void>;
  saveIntroSkip(uid: string, introSkip: Record<string, number>): Promise<void>;
  destroy(): void;
}
