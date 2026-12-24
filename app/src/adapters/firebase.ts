import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type Auth,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type Firestore,
} from 'firebase/firestore';
import { cleanExcerpt, decodeEntities } from '../lib/sanitize';
import type { AuthUser, Feed, ReadStateSnapshot, Story, UiPrefsSnapshot } from '../types';
import type { DataAdapter, Unsubscribe } from './types';

const firebaseConfig = {
  apiKey: 'AIzaSyBA4sMC6MGHYSCEd1ldTs2JPKVRAAbyYQk',
  authDomain: 'rss-reader-fyi.firebaseapp.com',
  projectId: 'rss-reader-fyi',
  storageBucket: 'rss-reader-fyi.firebasestorage.app',
  messagingSenderId: '110083336585',
  appId: '1:110083336585:web:2f123d7b0d96f85fa0d958',
};

const APP_ID = 'rss-reader-fyi';

export function friendlyAuthError(code?: string): string {
  switch (code) {
    case 'auth/invalid-email':
      return 'Invalid email address.';
    case 'auth/user-not-found':
      return 'No account found with that email.';
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please try again later.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection.';
    case 'auth/unauthorized-domain':
      return `Domain ${window.location.hostname} is not authorized in Firebase Auth.`;
    default:
      return `Sign-in failed (${code || 'unknown'}).`;
  }
}

/**
 * Read-only Firebase adapter for Phase 0 preview.
 * Reads the live Build 804 Firestore schema without performing any mutations.
 */
export class FirebaseAdapter implements DataAdapter {
  readonly mode = 'cloud' as const;
  private readonly app: FirebaseApp;
  private readonly auth: Auth;
  private readonly firestore: Firestore;
  private authUnsub: Unsubscribe | null = null;

  constructor() {
    this.app = initializeApp(firebaseConfig);
    this.auth = getAuth(this.app);
    this.firestore = getFirestore(this.app);
  }

  async initAuth(onChange: (user: AuthUser | null) => void): Promise<void> {
    // Await local persistence before subscribing so iOS Safari preserves sessions on cold start.
    await setPersistence(this.auth, browserLocalPersistence).catch(() => {});
    this.authUnsub?.();
    this.authUnsub = onAuthStateChanged(this.auth, (user) => {
      if (user) {
        onChange({ uid: user.uid, email: user.email ?? '' });
      } else {
        onChange(null);
      }
    });
  }

  async signIn(email: string, password: string): Promise<void> {
    await signInWithEmailAndPassword(this.auth, email, password);
  }

  async register(email: string, password: string): Promise<void> {
    await createUserWithEmailAndPassword(this.auth, email, password);
  }

  async resetPassword(email: string): Promise<void> {
    await sendPasswordResetEmail(this.auth, email);
  }

  async signOut(): Promise<void> {
    await firebaseSignOut(this.auth);
  }

  private mapFeedDoc(docId: string, data: Record<string, unknown>): Feed | null {
    const url = typeof data.url === 'string' ? data.url : '';
    if (!url) return null;
    const name =
      typeof data.name === 'string' && data.name.trim()
        ? data.name.trim()
        : typeof data.title === 'string' && data.title.trim()
          ? data.title.trim()
          : url;
    const category =
      typeof data.category === 'string' && data.category.trim()
        ? data.category.trim()
        : typeof data.folder === 'string' && data.folder.trim()
          ? data.folder.trim()
          : 'General';
    return {
      id: typeof data.id === 'string' ? data.id : docId,
      docId,
      url,
      name,
      title: typeof data.title === 'string' ? data.title : name,
      category,
      folder: typeof data.folder === 'string' ? data.folder : category,
      favicon: typeof data.favicon === 'string' ? data.favicon : undefined,
      preExtract: data.preExtract !== false,
    };
  }

  async fetchFeeds(uid: string): Promise<Feed[]> {
    const feedsRef = collection(this.firestore, 'artifacts', APP_ID, 'users', uid, 'feeds');
    const snap = await getDocs(feedsRef);
    const list: Feed[] = [];
    snap.forEach((docSnap) => {
      const feed = this.mapFeedDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
      if (feed) list.push(feed);
    });
    return list;
  }

  subscribeFeeds(
    uid: string,
    onUpdate: (feeds: Feed[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe {
    const feedsRef = collection(this.firestore, 'artifacts', APP_ID, 'users', uid, 'feeds');
    return onSnapshot(
      feedsRef,
      (snap) => {
        const list: Feed[] = [];
        snap.forEach((docSnap) => {
          const feed = this.mapFeedDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
          if (feed) list.push(feed);
        });
        onUpdate(list);
      },
      (err) => onError?.(err),
    );
  }

  subscribeReadState(
    uid: string,
    onUpdate: (state: ReadStateSnapshot) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe {
    const stateRef = doc(this.firestore, 'artifacts', APP_ID, 'users', uid, 'state', 'readState');
    return onSnapshot(
      stateRef,
      (snap) => {
        if (!snap.exists()) {
          onUpdate({ readHashes: [], readLinks: [], readLaterLinks: [] });
          return;
        }
        const data = snap.data() as Record<string, unknown>;
        onUpdate({
          readHashes: Array.isArray(data.readHashes) ? (data.readHashes as string[]) : [],
          readLinks: Array.isArray(data.readLinks) ? (data.readLinks as string[]) : [],
          readLaterLinks: Array.isArray(data.readLaterLinks) ? (data.readLaterLinks as string[]) : [],
        });
      },
      (err) => onError?.(err),
    );
  }

  async loadUiPrefs(uid: string): Promise<UiPrefsSnapshot | null> {
    const uiRef = doc(this.firestore, 'artifacts', APP_ID, 'users', uid, 'state', 'uiPrefs');
    const snap = await getDoc(uiRef);
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      categoryOrder: Array.isArray(data.categoryOrder) ? (data.categoryOrder as string[]) : [],
      todayExcluded: Array.isArray(data.todayExcluded) ? (data.todayExcluded as string[]) : [],
      muteWords: Array.isArray(data.muteWords) ? (data.muteWords as string[]) : [],
    };
  }

  async pullCloudStories(
    uid: string,
    sinceMs: number,
  ): Promise<{ stories: Story[]; maxFetchedAt: number }> {
    const storiesCol = collection(this.firestore, 'artifacts', APP_ID, 'users', uid, 'stories');
    const q = query(
      storiesCol,
      where('fetchedAt', '>', sinceMs),
      orderBy('fetchedAt', 'asc'),
      limit(300),
    );
    const snap = await getDocs(q);
    const stories: Story[] = [];
    let maxFetchedAt = sinceMs;

    snap.forEach((docSnap) => {
      const s = docSnap.data() as Record<string, unknown>;
      const link = typeof s.link === 'string' ? s.link : '';
      if (!link) return;
      const fetchedAt = typeof s.fetchedAt === 'number' ? s.fetchedAt : Date.now();
      const publishedAt = typeof s.publishedAt === 'number' ? s.publishedAt : fetchedAt;
      if (fetchedAt > maxFetchedAt) maxFetchedAt = fetchedAt;

      stories.push({
        id: typeof s.id === 'string' && s.id ? s.id : `cs:${docSnap.id}`,
        link,
        title: decodeEntities(typeof s.title === 'string' ? s.title : 'Untitled'),
        source: typeof s.source === 'string' && s.source ? s.source : 'Feed',
        feedUrl: typeof s.feedUrl === 'string' ? s.feedUrl : '',
        category: typeof s.category === 'string' && s.category ? s.category : 'General',
        author: decodeEntities(typeof s.author === 'string' ? s.author : ''),
        excerpt: cleanExcerpt(typeof s.excerpt === 'string' ? s.excerpt : ''),
        body: typeof s.body === 'string' ? s.body : '',
        bodyExtracted: Boolean(s.bodyExtracted),
        image: typeof s.image === 'string' ? s.image : '',
        audioUrl: typeof s.audioUrl === 'string' ? s.audioUrl : '',
        publishedAt,
        fetchedAt,
      });
    });

    return { stories, maxFetchedAt };
  }

  destroy(): void {
    this.authUnsub?.();
    this.authUnsub = null;
  }
}
