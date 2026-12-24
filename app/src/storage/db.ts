const DB_NAME = 'TodayV2DB';
const DB_VERSION = 1;

export type StoreName =
  | 'feeds'
  | 'stories'
  | 'metadata'
  | 'saved'
  | 'readLater'
  | 'history'
  | 'voiceQueue'
  | 'podcasts'
  | 'podcastEpisodes';

class TodayDatabase {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('feeds')) {
          db.createObjectStore('feeds', { keyPath: 'url' });
        }
        if (!db.objectStoreNames.contains('stories')) {
          const stories = db.createObjectStore('stories', { keyPath: 'link' });
          stories.createIndex('fetchedAt', 'fetchedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains('metadata')) {
          db.createObjectStore('metadata');
        }
        if (!db.objectStoreNames.contains('saved')) {
          db.createObjectStore('saved', { keyPath: 'link' });
        }
        if (!db.objectStoreNames.contains('readLater')) {
          db.createObjectStore('readLater', { keyPath: 'link' });
        }
        if (!db.objectStoreNames.contains('history')) {
          db.createObjectStore('history', { keyPath: 'link' });
        }
        if (!db.objectStoreNames.contains('voiceQueue')) {
          db.createObjectStore('voiceQueue', { keyPath: 'link' });
        }
        if (!db.objectStoreNames.contains('podcasts')) {
          db.createObjectStore('podcasts', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('podcastEpisodes')) {
          db.createObjectStore('podcastEpisodes', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Failed to open TodayV2DB'));
    });
    return this.dbPromise;
  }

  async getAll<T>(store: StoreName): Promise<T[]> {
    try {
      const db = await this.open();
      return await new Promise<T[]>((resolve, reject) => {
        const tx = db.transaction(store, 'readonly');
        const req = tx.objectStore(store).getAll();
        req.onsuccess = () => resolve((req.result as T[]) ?? []);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return [];
    }
  }

  async getMeta<T>(key: string): Promise<T | null> {
    try {
      const db = await this.open();
      return await new Promise<T | null>((resolve, reject) => {
        const tx = db.transaction('metadata', 'readonly');
        const req = tx.objectStore('metadata').get(key);
        req.onsuccess = () => resolve(req.result !== undefined ? (req.result as T) : null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return null;
    }
  }

  async setMeta<T>(key: string, value: T): Promise<void> {
    try {
      const db = await this.open();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('metadata', 'readwrite');
        tx.objectStore('metadata').put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Non-fatal in private browsing or restricted contexts.
    }
  }

  async put<T>(store: StoreName, item: T): Promise<void> {
    try {
      const db = await this.open();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Non-fatal cache write failure.
    }
  }

  async delete(store: StoreName, key: IDBValidKey): Promise<void> {
    try {
      const db = await this.open();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Non-fatal cache delete failure.
    }
  }

  async putMany<T>(store: StoreName, items: T[]): Promise<void> {
    if (items.length === 0) return;
    try {
      const db = await this.open();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        const os = tx.objectStore(store);
        for (const item of items) {
          os.put(item);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Non-fatal cache write failure.
    }
  }

  async replaceAll<T>(store: StoreName, items: T[]): Promise<void> {
    try {
      const db = await this.open();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        const os = tx.objectStore(store);
        os.clear();
        for (const item of items) {
          os.put(item);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Non-fatal cache write failure.
    }
  }
}

export const db = new TodayDatabase();
