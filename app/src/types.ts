export type ThemeMode = 'system' | 'dark' | 'light';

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

export interface BootConfig {
  theme: ThemeMode;
  sidebarCollapsed: boolean;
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
}

export interface ReadStateSnapshot {
  readHashes: string[];
  readLinks: string[];
  readLaterLinks: string[];
}

export interface UiPrefsSnapshot {
  categoryOrder: string[];
  todayExcluded: string[];
  muteWords: string[];
}

export interface FolderGroup {
  name: string;
  feeds: Feed[];
  unreadCount: number;
  feedUnreadCounts: Record<string, number>;
}
