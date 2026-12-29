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
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { hashLink, linkToDocId, sha256Hex24 } from '../lib/hash';
import { feedDocIdFromUrl } from '../lib/feedShortcuts';
import { cleanExcerpt, decodeEntities, getGoogleFaviconUrl, isSafeHttpUrl } from '../lib/sanitize';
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

const firebaseConfig = {
  apiKey: 'AIzaSyBA4sMC6MGHYSCEd1ldTs2JPKVRAAbyYQk',
  authDomain: 'rss-reader-fyi.firebaseapp.com',
  projectId: 'rss-reader-fyi',
  storageBucket: 'rss-reader-fyi.firebasestorage.app',
  messagingSenderId: '110083336585',
  appId: '1:110083336585:web:2f123d7b0d96f85fa0d958',
};

const APP_ID = 'rss-reader-fyi';
const VOICE_SYNTH_URL = 'https://us-central1-rss-reader-fyi.cloudfunctions.net/synthesizeVoice';
const VOICE_FEED_URL = 'https://us-central1-rss-reader-fyi.cloudfunctions.net/voiceFeed';
const PODCAST_API_URL = 'https://us-central1-rss-reader-fyi.cloudfunctions.net/podcastApi';
const DISCOVER_FEED_URL = 'https://us-central1-rss-reader-fyi.cloudfunctions.net/discoverFeed';
const EXTRACT_ARTICLE_URL = 'https://extractarticle-dj3dxu3xwq-uc.a.run.app';
const NINETY_DAYS_MS = 90 * 86_400_000;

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

function toTimestampMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'string' && val) {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function normalizeDateLike(val: unknown): string | number | null {
  if (val == null) return null;
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) return val;
  if (typeof val === 'string') return val.slice(0, 64);
  const ms = toTimestampMs(val);
  return ms > 0 ? new Date(ms).toISOString() : null;
}

function safeAudioUrl(raw: unknown): string {
  return typeof raw === 'string' && isSafeHttpUrl(raw) ? raw.slice(0, 2000) : '';
}

/**
 * Live Firebase adapter sharing the exact Build 804 Firestore schema under
 * artifacts/rss-reader-fyi/users/{uid}/*.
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

  private userCol(uid: string, name: string) {
    return collection(this.firestore, 'artifacts', APP_ID, 'users', uid, name);
  }

  private userDoc(uid: string, ...segments: string[]) {
    return doc(this.firestore, 'artifacts', APP_ID, 'users', uid, ...segments);
  }

  private async authedPost(
    url: string,
    payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const token = await this.auth.currentUser?.getIdToken();
    if (!token) return { ok: false, error: 'Sign in required' };
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    return (await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))) as Record<
      string,
      unknown
    >;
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
    const snap = await getDocs(this.userCol(uid, 'feeds'));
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
    return onSnapshot(
      this.userCol(uid, 'feeds'),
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

  async addFeed(uid: string, feed: Feed): Promise<Feed> {
    return this.updateFeed(uid, feed);
  }

  async updateFeed(uid: string, feed: Feed, oldDocId?: string): Promise<Feed> {
    const docId = feed.docId || feedDocIdFromUrl(feed.url);
    const category = (feed.category || feed.folder || 'General').trim().slice(0, 200) || 'General';
    const name = (feed.name || feed.title || feed.url).trim().slice(0, 300);
    const favicon = feed.favicon || getGoogleFaviconUrl(feed.url, 64) || '';
    // Strictly match firestore.rules isValidFeed allowlist (no extra keys).
    const payload = {
      id: (feed.id || crypto.randomUUID()).slice(0, 200),
      docId: docId.slice(0, 200),
      name,
      title: name,
      url: feed.url.trim().slice(0, 2000),
      category,
      folder: category,
      favicon: favicon.slice(0, 2000),
      preExtract: feed.preExtract !== false,
    };
    await setDoc(this.userDoc(uid, 'feeds', docId), payload);
    if (oldDocId && oldDocId !== docId) {
      await deleteDoc(this.userDoc(uid, 'feeds', oldDocId)).catch(() => {});
    }
    return { ...payload, favicon: payload.favicon || undefined };
  }

  async deleteFeed(uid: string, docId: string): Promise<void> {
    if (!docId) return;
    await deleteDoc(this.userDoc(uid, 'feeds', docId));
  }

  private parseReadStateDoc(data?: Record<string, unknown>): ReadStateSnapshot {
    if (!data) {
      return { readHashes: [], readLinks: [], readLaterLinks: [] };
    }
    return {
      readHashes: Array.isArray(data.readHashes) ? (data.readHashes as string[]) : [],
      readLinks: Array.isArray(data.readLinks) ? (data.readLinks as string[]) : [],
      readLaterLinks: Array.isArray(data.readLaterLinks) ? (data.readLaterLinks as string[]) : [],
    };
  }

  async fetchReadState(uid: string): Promise<ReadStateSnapshot> {
    const snap = await getDoc(this.userDoc(uid, 'state', 'readState'));
    return this.parseReadStateDoc(snap.exists() ? (snap.data() as Record<string, unknown>) : undefined);
  }

  subscribeReadState(
    uid: string,
    onUpdate: (state: ReadStateSnapshot) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe {
    const stateRef = this.userDoc(uid, 'state', 'readState');
    return onSnapshot(
      stateRef,
      (snap) => {
        onUpdate(
          this.parseReadStateDoc(snap.exists() ? (snap.data() as Record<string, unknown>) : undefined),
        );
      },
      (err) => onError?.(err),
    );
  }

  async markReadHash(uid: string, hash: string, isRead: boolean): Promise<void> {
    if (!hash) return;
    await this.markReadHashes(uid, [hash], isRead);
  }

  async markReadHashes(uid: string, hashes: string[], isRead: boolean): Promise<void> {
    const clean = Array.from(new Set(hashes.filter(Boolean)));
    if (clean.length === 0) return;
    const stateRef = this.userDoc(uid, 'state', 'readState');
    const updatedAt = new Date().toISOString();
    // Chunk defensively so large bulk mark-read ops stay well under Firestore limits.
    for (let i = 0; i < clean.length; i += 250) {
      const chunk = clean.slice(i, i + 250);
      try {
        await updateDoc(stateRef, {
          readHashes: isRead ? arrayUnion(...chunk) : arrayRemove(...chunk),
          updatedAt,
        });
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === 'not-found' && isRead) {
          await setDoc(stateRef, { readHashes: chunk, updatedAt });
        } else {
          throw err;
        }
      }
    }
  }

  async loadUiPrefs(uid: string): Promise<UiPrefsSnapshot | null> {
    const snap = await getDoc(this.userDoc(uid, 'state', 'uiPrefs'));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const rawRefresh = Number(data.autoRefresh);
    const rawLearnReset = Number(data.learnResetAt);
    const rawTally =
      data.readingTally && typeof data.readingTally === 'object'
        ? (data.readingTally as Record<string, { at: number; t: Record<string, [number, number]> }>)
        : undefined;
    return {
      categoryOrder: Array.isArray(data.categoryOrder) ? (data.categoryOrder as string[]) : [],
      todayExcluded: Array.isArray(data.todayExcluded) ? (data.todayExcluded as string[]) : [],
      muteWords: Array.isArray(data.muteWords) ? (data.muteWords as string[]) : [],
      autoRefresh:
        Number.isFinite(rawRefresh) && rawRefresh >= 0 && rawRefresh <= 10080
          ? Math.round(rawRefresh)
          : undefined,
      readingTally: rawTally,
      learnResetAt: Number.isFinite(rawLearnReset) ? rawLearnReset : undefined,
    };
  }

  async saveUiPrefs(
    uid: string,
    patch: { autoRefresh?: number; muteWords?: string[]; categoryOrder?: string[] },
  ): Promise<void> {
    const payload: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (typeof patch.autoRefresh === 'number' && Number.isFinite(patch.autoRefresh)) {
      payload.autoRefresh = Math.max(0, Math.min(10080, Math.round(patch.autoRefresh)));
    }
    if (Array.isArray(patch.muteWords)) {
      payload.muteWords = patch.muteWords.slice(0, 500).map((w) => String(w).slice(0, 200));
    }
    if (Array.isArray(patch.categoryOrder)) {
      payload.categoryOrder = patch.categoryOrder
        .slice(0, 500)
        .map((c) => String(c).slice(0, 200));
    }
    await setDoc(this.userDoc(uid, 'state', 'uiPrefs'), payload, { merge: true });
  }

  async saveReadingTally(
    uid: string,
    deviceId: string,
    tally: Record<string, [number, number]>,
  ): Promise<void> {
    await setDoc(
      this.userDoc(uid, 'state', 'uiPrefs'),
      {
        readingTally: {
          [deviceId]: { at: Date.now(), t: tally },
        },
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
  }

  async loadVoicePrefs(uid: string): Promise<VoicePrefsSnapshot | null> {
    const snap = await getDoc(this.userDoc(uid, 'state', 'voiceConfig'));
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    const voiceName =
      typeof d.voiceName === 'string' && /^[a-zA-Z0-9._-]{1,120}$/.test(d.voiceName)
        ? d.voiceName
        : 'en-US-Chirp3-HD-Charon';
    const voiceTier: 'chirp3' | 'wavenet' = d.voiceTier === 'wavenet' ? 'wavenet' : 'chirp3';
    return {
      voiceName,
      voiceTier,
      autoMarkRead: d.autoMarkRead !== false,
    };
  }

  async saveVoicePrefs(uid: string, patch: Partial<VoicePrefsSnapshot>): Promise<void> {
    // Strictly write only client-writable voicePrefFields() — never touch server quota/feedToken.
    const payload: Record<string, unknown> = { updatedAt: Date.now() };
    if (typeof patch.voiceName === 'string' && /^[a-zA-Z0-9._-]{1,120}$/.test(patch.voiceName)) {
      payload.voiceName = patch.voiceName;
    }
    if (patch.voiceTier === 'chirp3' || patch.voiceTier === 'wavenet') {
      payload.voiceTier = patch.voiceTier;
    }
    if (typeof patch.autoMarkRead === 'boolean') {
      payload.autoMarkRead = patch.autoMarkRead;
    }
    await setDoc(this.userDoc(uid, 'state', 'voiceConfig'), payload, { merge: true });
  }

  private mapStoryDoc(docId: string, s: Record<string, unknown>): Story | null {
    const link = typeof s.link === 'string' ? s.link : '';
    if (!link) return null;
    const fetchedAt = typeof s.fetchedAt === 'number' ? s.fetchedAt : Date.now();
    const publishedAt = typeof s.publishedAt === 'number' ? s.publishedAt : fetchedAt;
    return {
      id: typeof s.id === 'string' && s.id ? s.id : `cs:${docId}`,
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
      audioUrl: safeAudioUrl(s.audioUrl),
      publishedAt,
      fetchedAt,
    };
  }

  async pullCloudStories(
    uid: string,
    sinceMs: number,
    cold = false,
  ): Promise<{ stories: Story[]; maxFetchedAt: number }> {
    const byLink = new Map<string, Story>();
    let maxFetchedAt = cold ? 0 : sinceMs;

    const ingest = (snap: Awaited<ReturnType<typeof getDocs>>) => {
      snap.forEach((docSnap) => {
        const story = this.mapStoryDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (!story) return;
        if (story.fetchedAt > maxFetchedAt) maxFetchedAt = story.fetchedAt;
        const prev = byLink.get(story.link);
        if (!prev || (story.bodyExtracted && !prev.bodyExtracted) || story.fetchedAt >= prev.fetchedAt) {
          byLink.set(story.link, story);
        }
      });
    };

    if (cold) {
      // Pull newest stories first so fresh installs never stall behind older 3-day backlogs.
      const newestQuery = query(this.userCol(uid, 'stories'), orderBy('fetchedAt', 'desc'), limit(400));
      ingest(await getDocs(newestQuery));
    } else {
      const incQuery = query(
        this.userCol(uid, 'stories'),
        where('fetchedAt', '>', sinceMs),
        orderBy('fetchedAt', 'asc'),
        limit(300),
      );
      const snap = await getDocs(incQuery);
      ingest(snap);
      if (snap.size >= 300) {
        const tailQuery = query(this.userCol(uid, 'stories'), orderBy('fetchedAt', 'desc'), limit(200));
        ingest(await getDocs(tailQuery));
      }
    }

    return { stories: Array.from(byLink.values()), maxFetchedAt: maxFetchedAt || sinceMs };
  }

  async discoverFeed(
    url: string,
  ): Promise<{ ok: boolean; url?: string; title?: string; error?: string }> {
    if (!isSafeHttpUrl(url)) return { ok: false, error: 'Invalid URL' };
    try {
      const data = await this.authedPost(DISCOVER_FEED_URL, { url });
      if (!data.ok || typeof data.url !== 'string' || !isSafeHttpUrl(data.url)) {
        return {
          ok: false,
          error: typeof data.error === 'string' ? data.error : 'No feed found',
        };
      }
      return {
        ok: true,
        url: data.url,
        title: typeof data.title === 'string' ? data.title : undefined,
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Feed discovery failed' };
    }
  }

  async extractArticle(url: string): Promise<{
    ok: boolean;
    title?: string;
    byline?: string;
    content?: string;
    wordCount?: number;
    ogImage?: string;
    audioUrl?: string;
    error?: string;
  }> {
    if (!isSafeHttpUrl(url)) return { ok: false, error: 'Invalid URL' };
    try {
      const token = await this.auth.currentUser?.getIdToken();
      if (!token) return { ok: false, error: 'Sign in required' };
      const res = await fetch(EXTRACT_ARTICLE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ url }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      const data = (await res.json()) as Record<string, unknown>;
      if (!data.ok || typeof data.content !== 'string') {
        return { ok: false, error: typeof data.error === 'string' ? data.error : 'Extraction failed' };
      }
      return {
        ok: true,
        title: typeof data.title === 'string' ? data.title : '',
        byline: typeof data.byline === 'string' ? data.byline : '',
        content: data.content,
        wordCount: typeof data.wordCount === 'number' ? data.wordCount : 0,
        ogImage: typeof data.ogImage === 'string' ? data.ogImage : '',
        audioUrl: typeof data.audioUrl === 'string' ? safeAudioUrl(data.audioUrl) : '',
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Extraction failed' };
    }
  }

  subscribeBucket(
    uid: string,
    bucket: BucketName,
    onUpdate: (items: BucketItem[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe {
    return onSnapshot(
      this.userCol(uid, bucket),
      (snap) => {
        const items: BucketItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          const link = typeof d.link === 'string' ? d.link : '';
          if (!link) return;
          items.push({
            link,
            title: decodeEntities(typeof d.title === 'string' ? d.title : link),
            source: typeof d.source === 'string' ? d.source : '',
            feedUrl: typeof d.feedUrl === 'string' ? d.feedUrl : '',
            excerpt: cleanExcerpt(typeof d.excerpt === 'string' ? d.excerpt : ''),
            body: typeof d.body === 'string' ? d.body : '',
            author: decodeEntities(typeof d.author === 'string' ? d.author : ''),
            image: typeof d.image === 'string' ? d.image : '',
            timestamp: normalizeDateLike(d.timestamp),
            addedAt:
              typeof d.addedAt === 'string'
                ? d.addedAt
                : new Date(toTimestampMs(d.addedAt) || Date.now()).toISOString(),
          });
        });
        onUpdate(items);
      },
      (err) => onError?.(err),
    );
  }

  async addToBucket(uid: string, bucket: BucketName, item: BucketItem): Promise<void> {
    const docId = linkToDocId(item.link);
    const payload = {
      link: item.link.slice(0, 2000),
      title: String(item.title || '').slice(0, 1000),
      source: String(item.source || '').slice(0, 300),
      feedUrl: String(item.feedUrl || '').slice(0, 2000),
      excerpt: String(item.excerpt || '').slice(0, 5000),
      body: String(item.body || '').slice(0, 400000),
      author: String(item.author || '').slice(0, 300),
      image: String(item.image || '').slice(0, 2000),
      timestamp: normalizeDateLike(item.timestamp),
      addedAt: item.addedAt || new Date().toISOString(),
    };
    await setDoc(this.userDoc(uid, bucket, docId), payload);
  }

  async removeFromBucket(uid: string, bucket: BucketName, link: string): Promise<void> {
    await deleteDoc(this.userDoc(uid, bucket, linkToDocId(link)));
  }

  subscribeHistory(
    uid: string,
    onUpdate: (items: HistoryItem[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe {
    const cutoff = Date.now() - NINETY_DAYS_MS;
    const q = query(
      this.userCol(uid, 'history'),
      where('readAt', '>', cutoff),
      orderBy('readAt', 'desc'),
      limit(500),
    );
    return onSnapshot(
      q,
      (snap) => {
        const items: HistoryItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          const link = typeof d.link === 'string' ? d.link : '';
          if (!link) return;
          items.push({
            link,
            title: decodeEntities(typeof d.title === 'string' ? d.title : link),
            source: typeof d.source === 'string' ? d.source : '',
            feedUrl: typeof d.feedUrl === 'string' ? d.feedUrl : '',
            excerpt: cleanExcerpt(typeof d.excerpt === 'string' ? d.excerpt : ''),
            author: decodeEntities(typeof d.author === 'string' ? d.author : ''),
            timestamp: normalizeDateLike(d.timestamp),
            readAt: typeof d.readAt === 'number' ? d.readAt : toTimestampMs(d.readAt),
          });
        });
        onUpdate(items);
      },
      (err) => onError?.(err),
    );
  }

  async saveHistoryItem(uid: string, item: HistoryItem): Promise<void> {
    const readAt = Number.isFinite(item.readAt) && item.readAt >= 0 ? item.readAt : Date.now();
    const payload = {
      link: item.link.slice(0, 2000),
      title: String(item.title || '').slice(0, 500),
      source: String(item.source || '').slice(0, 200),
      feedUrl: String(item.feedUrl || '').slice(0, 2000),
      excerpt: String(item.excerpt || '').slice(0, 1000),
      author: String(item.author || '').slice(0, 200),
      timestamp: normalizeDateLike(item.timestamp),
      readAt,
      expireAt: Timestamp.fromMillis(readAt + NINETY_DAYS_MS),
    };
    await setDoc(this.userDoc(uid, 'history', hashLink(item.link)), payload, { merge: true });
  }

  async deleteHistoryItem(uid: string, link: string): Promise<void> {
    await deleteDoc(this.userDoc(uid, 'history', hashLink(link)));
  }

  subscribeVoiceQueue(
    uid: string,
    onUpdate: (items: VoiceQueueItem[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe {
    return onSnapshot(
      this.userCol(uid, 'voiceQueue'),
      (snap) => {
        const items: VoiceQueueItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          const link = typeof d.link === 'string' ? d.link : '';
          if (!link) return;
          const dur =
            typeof d.durationSec === 'number'
              ? d.durationSec
              : typeof d.duration === 'number'
                ? d.duration
                : 0;
          items.push({
            id: typeof d.id === 'string' && d.id ? d.id : docSnap.id,
            link,
            title: decodeEntities(typeof d.title === 'string' ? d.title : 'Untitled'),
            source: typeof d.source === 'string' ? d.source : '',
            feedUrl: typeof d.feedUrl === 'string' ? d.feedUrl : '',
            author: decodeEntities(typeof d.author === 'string' ? d.author : ''),
            excerpt: cleanExcerpt(typeof d.excerpt === 'string' ? d.excerpt : ''),
            body: typeof d.body === 'string' ? d.body : '',
            image: typeof d.image === 'string' ? d.image : '',
            order: typeof d.order === 'number' ? d.order : 0,
            status: typeof d.status === 'string' ? d.status : 'queued',
            played: Boolean(d.played),
            playedAt: d.playedAt ? toTimestampMs(d.playedAt) || null : null,
            duration: typeof d.duration === 'number' ? d.duration : dur,
            durationSec: dur,
            audioUrl: safeAudioUrl(d.audioUrl),
            audioSource: d.audioSource === 'native' ? 'native' : 'tts',
            errorMsg:
              typeof d.errorMsg === 'string'
                ? d.errorMsg
                : typeof d.error === 'string'
                  ? d.error
                  : '',
            timestamp: normalizeDateLike(d.timestamp),
            addedAt:
              typeof d.addedAt === 'string'
                ? d.addedAt
                : new Date(toTimestampMs(d.addedAt) || Date.now()).toISOString(),
            updatedAt: toTimestampMs(d.updatedAt) || Date.now(),
          });
        });
        onUpdate(items);
      },
      (err) => onError?.(err),
    );
  }

  async addToVoiceQueue(uid: string, item: VoiceQueueItem): Promise<void> {
    const docId = item.id || (await sha256Hex24(item.link));
    const audioUrl = safeAudioUrl(item.audioUrl);
    const payload = {
      id: docId,
      link: item.link.slice(0, 2000),
      title: String(item.title || 'Untitled').slice(0, 500),
      source: String(item.source || '').slice(0, 300),
      feedUrl: String(item.feedUrl || '').slice(0, 2000),
      author: String(item.author || '').slice(0, 200),
      excerpt: String(item.excerpt || '').slice(0, 2000),
      body: String(item.body || '').slice(0, 180000),
      image: String(item.image || '').slice(0, 2000),
      order: item.order,
      status: item.status,
      audioSource: item.audioSource,
      audioUrl,
      played: Boolean(item.played),
      timestamp: normalizeDateLike(item.timestamp),
      addedAt: item.addedAt || new Date().toISOString(),
      updatedAt: Date.now(),
    };
    await setDoc(this.userDoc(uid, 'voiceQueue', docId), payload, { merge: true });
  }

  async reorderVoiceQueue(
    uid: string,
    items: Array<{ id: string; link: string; order: number }>,
  ): Promise<void> {
    const now = Date.now();
    await Promise.all(
      items.map(async (it) => {
        const docId = it.id || (await sha256Hex24(it.link));
        await setDoc(
          this.userDoc(uid, 'voiceQueue', docId),
          { order: it.order, updatedAt: now },
          { merge: true },
        );
      }),
    );
  }

  async getVoiceFeedToken(
    rotate = false,
  ): Promise<{ ok: boolean; feedUrl?: string; error?: string }> {
    const res = await this.authedPost(VOICE_SYNTH_URL, {
      action: rotate ? 'rotateToken' : 'getToken',
    });
    if (!res.ok || !res.uid || !res.feedToken) {
      return {
        ok: false,
        error: typeof res.error === 'string' ? res.error : 'Could not load podcast RSS link',
      };
    }
    const feedUrl = `${VOICE_FEED_URL}?u=${encodeURIComponent(String(res.uid))}&t=${encodeURIComponent(String(res.feedToken))}`;
    return { ok: true, feedUrl };
  }

  async markVoiceItemPlayed(uid: string, item: VoiceQueueItem, played: boolean): Promise<void> {
    const docId = item.id || (await sha256Hex24(item.link));
    await setDoc(
      this.userDoc(uid, 'voiceQueue', docId),
      { played, playedAt: played ? Date.now() : null, updatedAt: Date.now() },
      { merge: true },
    );
  }

  async removeVoiceItem(uid: string, item: VoiceQueueItem): Promise<void> {
    const docId = item.id || (await sha256Hex24(item.link));
    await deleteDoc(this.userDoc(uid, 'voiceQueue', docId));
    if (item.audioSource === 'tts' && docId && item.status !== 'queued') {
      void this.authedPost(VOICE_SYNTH_URL, { action: 'deleteAudio', id: docId }).catch(() => {});
    }
  }

  async triggerVoiceSynthesize(
    item: VoiceQueueItem,
    voicePrefs?: Partial<VoicePrefsSnapshot>,
  ): Promise<{ ok: boolean; error?: string; patch?: Partial<VoiceQueueItem> }> {
    const voiceName = voicePrefs?.voiceName || 'en-US-Chirp3-HD-Charon';
    const voiceTier = voicePrefs?.voiceTier || (voiceName.includes('Wavenet') ? 'wavenet' : 'chirp3');
    const res = await this.authedPost(VOICE_SYNTH_URL, {
      action: 'synthesize',
      id: item.id,
      link: item.link,
      title: item.title,
      source: item.source,
      bodyHtml: item.body || '',
      bodyText: '',
      audioUrl: item.audioSource === 'native' ? item.audioUrl : '',
      voiceTier,
      voiceName,
      allowSnippet: false,
      forceResynthesize: false,
    });
    if (!res.ok) {
      return {
        ok: false,
        error: typeof res.error === 'string' ? res.error : 'Voice synthesis failed',
      };
    }
    return {
      ok: true,
      patch: {
        status: typeof res.status === 'string' ? res.status : 'ready',
        audioUrl: safeAudioUrl(res.audioUrl),
        audioSource: res.audioSource === 'native' ? 'native' : 'tts',
        durationSec: typeof res.durationSec === 'number' ? res.durationSec : item.durationSec,
        duration: typeof res.duration === 'number' ? res.duration : item.duration,
        errorMsg: '',
      },
    };
  }

  subscribePodcasts(
    uid: string,
    onShows: (shows: PodcastShow[]) => void,
    onEpisodes: (podcastId: string, episodes: PodcastEpisode[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe {
    const epUnsubs = new Map<string, Unsubscribe>();
    const showsMap = new Map<string, PodcastShow>();

    const attachShowEpisodes = (showId: string) => {
      if (epUnsubs.has(showId)) return;
      const unsub = onSnapshot(
        this.userCol(uid, `podcasts/${showId}/episodes`),
        (snap) => {
          const eps: PodcastEpisode[] = [];
          snap.forEach((docSnap) => {
            const d = docSnap.data() as Record<string, unknown>;
            const durSec =
              typeof d.durationSec === 'number'
                ? d.durationSec
                : typeof d.duration === 'number'
                  ? d.duration
                  : 0;
            eps.push({
              id: docSnap.id,
              podcastId: showId,
              title: decodeEntities(typeof d.title === 'string' ? d.title : 'Untitled Episode'),
              podcastTitle: typeof d.podcastTitle === 'string' ? d.podcastTitle : '',
              showTitle: typeof d.showTitle === 'string' ? d.showTitle : '',
              source: typeof d.source === 'string' ? d.source : '',
              link: typeof d.link === 'string' ? d.link : '',
              audioUrl: safeAudioUrl(d.audioUrl),
              description: typeof d.description === 'string' ? d.description : '',
              excerpt: cleanExcerpt(
                typeof d.excerpt === 'string'
                  ? d.excerpt
                  : typeof d.summary === 'string'
                    ? d.summary
                    : typeof d.description === 'string'
                      ? d.description
                      : '',
              ),
              image: typeof d.image === 'string' ? d.image : '',
              duration:
                typeof d.duration === 'number' || typeof d.duration === 'string'
                  ? d.duration
                  : null,
              durationSec: durSec,
              played: Boolean(d.played),
              playedAt: d.playedAt ? toTimestampMs(d.playedAt) || null : null,
              publishedAt: toTimestampMs(d.publishedAt) || toTimestampMs(d.timestamp) || 0,
            });
          });
          eps.sort((a, b) => b.publishedAt - a.publishedAt);
          onEpisodes(showId, eps);
        },
        (err) => onError?.(err),
      );
      epUnsubs.set(showId, unsub);
    };

    const unsubShows = onSnapshot(
      this.userCol(uid, 'podcasts'),
      (snap) => {
        snap.docChanges().forEach((ch) => {
          const id = ch.doc.id;
          if (ch.type === 'removed') {
            epUnsubs.get(id)?.();
            epUnsubs.delete(id);
            showsMap.delete(id);
            onEpisodes(id, []);
          } else {
            const d = ch.doc.data() as Record<string, unknown>;
            const feedUrl = typeof d.feedUrl === 'string' ? d.feedUrl : '';
            if (!feedUrl) return;
            showsMap.set(id, {
              id,
              feedUrl,
              title: decodeEntities(typeof d.title === 'string' ? d.title : 'Podcast'),
              author: decodeEntities(typeof d.author === 'string' ? d.author : ''),
              description: cleanExcerpt(typeof d.description === 'string' ? d.description : ''),
              artwork: typeof d.artwork === 'string' ? d.artwork : '',
              image: typeof d.image === 'string' ? d.image : '',
              playbackRate:
                typeof d.playbackRate === 'number' && d.playbackRate >= 0.5 && d.playbackRate <= 3
                  ? d.playbackRate
                  : 1,
              updatedAt: toTimestampMs(d.updatedAt),
            });
            attachShowEpisodes(id);
          }
        });
        onShows(Array.from(showsMap.values()).sort((a, b) => a.title.localeCompare(b.title)));
      },
      (err) => onError?.(err),
    );

    return () => {
      unsubShows();
      for (const unsub of epUnsubs.values()) unsub();
      epUnsubs.clear();
    };
  }

  async searchPodcasts(
    term: string,
  ): Promise<{ ok: boolean; results?: PodcastSearchResult[]; error?: string }> {
    const res = await this.authedPost(PODCAST_API_URL, { action: 'search', term });
    if (!res.ok) {
      return { ok: false, error: typeof res.error === 'string' ? res.error : 'Search failed' };
    }
    const results = Array.isArray(res.results) ? (res.results as PodcastSearchResult[]) : [];
    return { ok: true, results };
  }

  async subscribePodcast(
    feedUrl: string,
  ): Promise<{ ok: boolean; podcast?: PodcastShow; error?: string }> {
    const res = await this.authedPost(PODCAST_API_URL, { action: 'subscribe', feedUrl });
    if (!res.ok) {
      return { ok: false, error: typeof res.error === 'string' ? res.error : 'Could not subscribe' };
    }
    return { ok: true, podcast: res.podcast as PodcastShow | undefined };
  }

  async refreshPodcasts(
    podcastId?: string | null,
    force = false,
  ): Promise<{ ok: boolean; newEpisodes?: number; error?: string }> {
    const res = await this.authedPost(PODCAST_API_URL, {
      action: 'refresh',
      podcastId: podcastId || undefined,
      force,
    });
    if (!res.ok) {
      return { ok: false, error: typeof res.error === 'string' ? res.error : 'Refresh failed' };
    }
    return {
      ok: true,
      newEpisodes: typeof res.newEpisodes === 'number' ? res.newEpisodes : 0,
    };
  }

  async unsubscribePodcast(podcastId: string): Promise<{ ok: boolean; error?: string }> {
    const res = await this.authedPost(PODCAST_API_URL, { action: 'unsubscribe', podcastId });
    if (!res.ok) {
      return { ok: false, error: typeof res.error === 'string' ? res.error : 'Unsubscribe failed' };
    }
    return { ok: true };
  }

  async savePodcastPlaybackRate(uid: string, podcastId: string, rate: number): Promise<void> {
    if (!podcastId || !Number.isFinite(rate) || rate < 0.5 || rate > 3) return;
    await setDoc(
      this.userDoc(uid, 'podcasts', podcastId),
      { playbackRate: rate, updatedAt: Date.now() },
      { merge: true },
    );
  }

  async setEpisodePlayed(
    uid: string,
    podcastId: string,
    episodeId: string,
    played: boolean,
  ): Promise<void> {
    await setDoc(
      this.userDoc(uid, 'podcasts', podcastId, 'episodes', episodeId),
      { played, playedAt: played ? Date.now() : null, updatedAt: Date.now() },
      { merge: true },
    );
  }

  async fetchPodcastArt(url: string): Promise<string | null> {
    if (!isSafeHttpUrl(url)) return null;
    try {
      const res = await this.authedPost(PODCAST_API_URL, { action: 'art', url });
      if (res.ok && typeof res.dataUrl === 'string' && res.dataUrl.startsWith('data:image/')) {
        return res.dataUrl;
      }
      return null;
    } catch {
      return null;
    }
  }

  subscribeAudioProgress(
    uid: string,
    onUpdate: (positions: Record<string, AudioProgressEntry>, introSkip: Record<string, number>) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe {
    return onSnapshot(
      this.userDoc(uid, 'state', 'audioProgress'),
      (snap) => {
        if (!snap.exists()) {
          onUpdate({}, {});
          return;
        }
        const data = snap.data() as Record<string, unknown>;
        const rawPos = data.positions;
        const positions =
          rawPos && typeof rawPos === 'object'
            ? (rawPos as Record<string, AudioProgressEntry>)
            : {};
        const rawIntro = data.introSkip;
        const introSkip: Record<string, number> = {};
        if (rawIntro && typeof rawIntro === 'object') {
          for (const [pid, sec] of Object.entries(rawIntro as Record<string, unknown>)) {
            const n = Number(sec);
            if (n === 0 || n === 15 || n === 30 || n === 60) {
              introSkip[pid] = n;
            }
          }
        }
        onUpdate(positions, introSkip);
      },
      (err) => onError?.(err),
    );
  }

  async saveAudioProgress(
    uid: string,
    positions: Record<string, AudioProgressEntry>,
  ): Promise<void> {
    const entries = Object.entries(positions)
      .sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0))
      .slice(0, 250);
    await setDoc(
      this.userDoc(uid, 'state', 'audioProgress'),
      { positions: Object.fromEntries(entries), updatedAt: Date.now() },
      { merge: true },
    );
  }

  async saveIntroSkip(uid: string, introSkip: Record<string, number>): Promise<void> {
    await setDoc(
      this.userDoc(uid, 'state', 'audioProgress'),
      { introSkip, updatedAt: Date.now() },
      { merge: true },
    );
  }

  destroy(): void {
    this.authUnsub?.();
    this.authUnsub = null;
  }
}
