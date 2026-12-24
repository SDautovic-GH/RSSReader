import type {
  AudioProgressEntry,
  AuthUser,
  BucketItem,
  BucketName,
  Feed,
  HistoryItem,
  PodcastEpisode,
  PodcastShow,
  ReadStateSnapshot,
  Story,
  UiPrefsSnapshot,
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
  subscribeReadState(
    uid: string,
    onUpdate: (state: ReadStateSnapshot) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe;
  markReadHash(uid: string, hash: string, isRead: boolean): Promise<void>;
  loadUiPrefs(uid: string): Promise<UiPrefsSnapshot | null>;
  pullCloudStories(uid: string, sinceMs: number): Promise<{ stories: Story[]; maxFetchedAt: number }>;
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
  markVoiceItemPlayed(uid: string, item: VoiceQueueItem, played: boolean): Promise<void>;
  removeVoiceItem(uid: string, item: VoiceQueueItem): Promise<void>;
  triggerVoiceSynthesize(item: VoiceQueueItem): Promise<{ ok: boolean; error?: string; patch?: Partial<VoiceQueueItem> }>;
  subscribePodcasts(
    uid: string,
    onShows: (shows: PodcastShow[]) => void,
    onEpisodes: (podcastId: string, episodes: PodcastEpisode[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe;
  setEpisodePlayed(uid: string, podcastId: string, episodeId: string, played: boolean): Promise<void>;
  fetchPodcastArt(url: string): Promise<string | null>;
  subscribeAudioProgress(
    uid: string,
    onUpdate: (positions: Record<string, AudioProgressEntry>) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe;
  saveAudioProgress(uid: string, positions: Record<string, AudioProgressEntry>): Promise<void>;
  destroy(): void;
}
