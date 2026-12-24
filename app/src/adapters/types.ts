import type { AuthUser, Feed, ReadStateSnapshot, Story, UiPrefsSnapshot } from '../types';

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
  loadUiPrefs(uid: string): Promise<UiPrefsSnapshot | null>;
  pullCloudStories(uid: string, sinceMs: number): Promise<{ stories: Story[]; maxFetchedAt: number }>;
  destroy(): void;
}
