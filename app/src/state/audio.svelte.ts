import type { AudioProgressEntry, AudioTrack } from '../types';

const RATES = [1, 1.25, 1.5, 1.75, 2];
const RESUME_REWIND_SEC = 4;

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function parseDurationSeconds(val: number | string | null | undefined, fallbackSec = 0): number {
  if (fallbackSec > 0 && Number.isFinite(fallbackSec)) return fallbackSec;
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  if (typeof val === 'string' && val.trim()) {
    const parts = val.trim().split(':').map((p) => Number(p));
    if (parts.every((n) => Number.isFinite(n) && n >= 0)) {
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      if (parts.length === 1) return parts[0];
    }
  }
  return 0;
}

class AudioPlayerStore {
  track = $state<AudioTrack | null>(null);
  playing = $state(false);
  loading = $state(false);
  currentTime = $state(0);
  duration = $state(0);
  rate = $state(1);
  minimized = $state(false);
  error = $state('');
  progressMap = $state<Record<string, AudioProgressEntry>>({});

  private audio: HTMLAudioElement | null = null;
  private lastPosReportAt = 0;
  private lastSaveAt = 0;
  private lastMetaKey = '';
  private onProgressSave: ((positions: Record<string, AudioProgressEntry>) => void) | null = null;
  private onRateChange: ((track: AudioTrack, rate: number) => void) | null = null;
  private onEnded: ((track: AudioTrack) => void) | null = null;

  private ensureAudio(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const el = document.createElement('audio');
    el.id = 'brief-media-audio';
    el.setAttribute('playsinline', '');
    el.setAttribute('webkit-playsinline', '');
    el.setAttribute('referrerpolicy', 'no-referrer');
    el.preload = 'auto';
    el.style.display = 'none';
    (el as HTMLAudioElement & { referrerPolicy?: string }).referrerPolicy = 'no-referrer';
    document.body.appendChild(el);

    el.addEventListener('play', () => {
      this.playing = true;
      this.loading = false;
      this.updateMediaSessionPlaybackState();
    });
    el.addEventListener('pause', () => {
      this.playing = false;
      this.saveCurrentProgress(true);
      this.updateMediaSessionPlaybackState();
    });
    el.addEventListener('waiting', () => {
      this.loading = true;
    });
    el.addEventListener('playing', () => {
      this.loading = false;
      this.error = '';
      // Re-bind Media Session once the iOS audio session is active so Lock Screen ±15s buttons stay enabled.
      this.wireMediaSessionHandlers();
      if (this.track) this.updateMediaSessionMetadata(this.track);
      this.updateMediaSessionPlaybackState();
      this.syncPositionState(true);
    });
    el.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        this.duration = el.duration;
      }
      this.syncPositionState(true);
    });
    el.addEventListener('durationchange', () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        this.duration = el.duration;
      }
      this.syncPositionState(true);
    });
    el.addEventListener('seeked', () => {
      this.currentTime = el.currentTime || 0;
      this.syncPositionState(true);
    });
    el.addEventListener('timeupdate', () => {
      this.currentTime = el.currentTime || 0;
      if (Number.isFinite(el.duration) && el.duration > 0) {
        this.duration = el.duration;
      }
      this.syncPositionState(false);
      this.saveCurrentProgress(false);
    });
    el.addEventListener('ended', () => {
      this.playing = false;
      const finished = this.track;
      if (finished) {
        this.progressMap = {
          ...this.progressMap,
          [finished.key]: { pos: 0, dur: this.duration, at: Date.now() },
        };
        this.onProgressSave?.(this.progressMap);
        this.onEnded?.(finished);
      }
    });
    el.addEventListener('error', () => {
      // Ignore abort errors caused by switching tracks rapidly.
      const code = el.error?.code;
      if (code === MediaError.MEDIA_ERR_ABORTED) return;
      this.playing = false;
      this.loading = false;
      this.error = 'Unable to play this audio stream.';
    });

    this.audio = el;
    this.wireMediaSessionHandlers();
    return el;
  }

  setOnProgressSave(cb: (positions: Record<string, AudioProgressEntry>) => void): void {
    this.onProgressSave = cb;
  }

  setOnRateChange(cb: (track: AudioTrack, rate: number) => void): void {
    this.onRateChange = cb;
  }

  setOnEnded(cb: (track: AudioTrack) => void): void {
    this.onEnded = cb;
  }

  mergeProgress(remote: Record<string, AudioProgressEntry>): void {
    let changed = false;
    const next = { ...this.progressMap };
    for (const [k, v] of Object.entries(remote)) {
      if (!v || typeof v !== 'object') continue;
      const cur = next[k];
      if (!cur || (v.at || 0) > (cur.at || 0)) {
        next[k] = v;
        changed = true;
      }
    }
    if (changed) {
      this.progressMap = next;
    }
  }

  playTrack(next: AudioTrack): void {
    if (!next.audioUrl) {
      this.error = 'No audio URL available yet.';
      return;
    }
    const el = this.ensureAudio();
    this.error = '';

    const isSame = this.track?.key === next.key;
    if (isSame) {
      this.wireMediaSessionHandlers();
      this.updateMediaSessionMetadata(next);
      this.updateMediaSessionPlaybackState();
      if (el.paused) {
        el.play().catch(() => {
          this.error = 'Playback was blocked. Tap play again.';
        });
      }
      return;
    }

    this.saveCurrentProgress(true);
    this.track = next;
    this.duration = next.duration || 0;
    this.loading = true;
    if (
      typeof next.playbackRate === 'number' &&
      Number.isFinite(next.playbackRate) &&
      next.playbackRate >= 0.5 &&
      next.playbackRate <= 3
    ) {
      this.rate = next.playbackRate;
    }
    el.src = next.audioUrl;
    el.defaultPlaybackRate = this.rate;
    el.playbackRate = this.rate;

    const saved = this.progressMap[next.key];
    let startAt = 0;
    if (saved && saved.pos > 5 && (!saved.dur || saved.pos < saved.dur - 10)) {
      startAt = Math.max(0, saved.pos - RESUME_REWIND_SEC);
    } else if (
      next.kind === 'podcast' &&
      typeof next.introSkip === 'number' &&
      next.introSkip > 0 &&
      (!next.duration || next.introSkip < next.duration - 15)
    ) {
      startAt = next.introSkip;
    }
    this.currentTime = startAt;
    if (startAt > 0) {
      const seekOnce = () => {
        try {
          el.currentTime = startAt;
        } catch {
          // Ignore seek errors before metadata is ready.
        }
      };
      if (el.readyState >= 1) {
        seekOnce();
      } else {
        el.addEventListener('loadedmetadata', seekOnce, { once: true });
      }
    }

    this.wireMediaSessionHandlers();
    this.updateMediaSessionMetadata(next);
    this.updateMediaSessionPlaybackState();
    el.play().catch(() => {
      this.loading = false;
      this.playing = false;
    });
  }

  togglePlay(next?: AudioTrack): void {
    if (next && next.key !== this.track?.key) {
      this.playTrack(next);
      return;
    }
    if (!this.track || !this.audio) {
      if (next) this.playTrack(next);
      return;
    }
    if (this.audio.paused) {
      this.audio.play().catch(() => {
        this.error = 'Playback was blocked. Tap play again.';
      });
    } else {
      this.audio.pause();
    }
  }

  pause(): void {
    this.audio?.pause();
  }

  seek(seconds: number): void {
    if (!this.audio || !Number.isFinite(seconds)) return;
    const clamped = Math.max(0, this.duration > 0 ? Math.min(seconds, this.duration) : seconds);
    try {
      this.audio.currentTime = clamped;
      this.currentTime = clamped;
      this.syncPositionState(true);
      this.saveCurrentProgress(true);
    } catch {
      // Ignore seek errors while loading.
    }
  }

  skip(deltaSec: number): void {
    this.seek((this.audio?.currentTime ?? this.currentTime) + deltaSec);
  }

  cycleRate(): void {
    const idx = RATES.indexOf(this.rate);
    this.rate = RATES[(idx + 1) % RATES.length];
    if (this.audio) {
      this.audio.defaultPlaybackRate = this.rate;
      this.audio.playbackRate = this.rate;
      this.syncPositionState(true);
    }
    if (this.track) {
      this.onRateChange?.(this.track, this.rate);
    }
  }

  setMinimized(next: boolean): void {
    this.minimized = next;
  }

  toggleMinimized(): void {
    this.minimized = !this.minimized;
  }

  close(): void {
    this.saveCurrentProgress(true);
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.track = null;
    this.playing = false;
    this.loading = false;
    this.currentTime = 0;
    this.duration = 0;
    this.minimized = false;
    this.error = '';
    this.lastMetaKey = '';
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
    }
  }

  private saveCurrentProgress(force: boolean): void {
    if (!this.track) return;
    const now = Date.now();
    if (!force && now - this.lastSaveAt < 5000) return;
    this.lastSaveAt = now;
    const pos = Math.floor(this.audio?.currentTime ?? this.currentTime);
    if (pos <= 0 && !force) return;
    this.progressMap = {
      ...this.progressMap,
      [this.track.key]: { pos, dur: Math.floor(this.duration || 0), at: now },
    };
    this.onProgressSave?.(this.progressMap);
  }

  private updateMediaSessionMetadata(track: AudioTrack): void {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    try {
      const art = track.artwork || new URL('/icon-512.png', location.href).href;
      const metaKey = `${track.key}|${track.title || ''}|${track.subtitle || ''}|${art}`;
      if (this.lastMetaKey === metaKey) return;
      this.lastMetaKey = metaKey;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.subtitle,
        album: track.kind === 'podcast' ? 'Brief Podcasts' : 'Brief Listen Later',
        artwork: [{ src: art, sizes: '512x512', type: 'image/png' }],
      });
    } catch {
      // Ignore MediaMetadata errors on older browsers.
    }
  }

  private updateMediaSessionPlaybackState(): void {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = this.playing ? 'playing' : 'paused';
  }

  private syncPositionState(force: boolean): void {
    if (!('mediaSession' in navigator) || !('setPositionState' in navigator.mediaSession)) return;
    const now = Date.now();
    if (!force && now - this.lastPosReportAt < 1000) return;
    this.lastPosReportAt = now;
    if (!Number.isFinite(this.duration) || this.duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: this.duration,
        playbackRate: this.rate,
        position: Math.min(Math.max(0, this.currentTime), this.duration),
      });
    } catch {
      // Ignore transient invalid state.
    }
  }

  private wireMediaSessionHandlers(): void {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Action unsupported on this browser.
      }
    };
    safeSet('play', () => {
      if (this.audio?.paused) {
        this.audio.play().catch(() => {});
      }
    });
    safeSet('pause', () => {
      if (this.audio && !this.audio.paused) {
        this.audio.pause();
      }
    });
    safeSet('seekbackward', (details) => this.skip(-(details.seekOffset || 15)));
    safeSet('seekforward', (details) => this.skip(details.seekOffset || 15));
    // Map Lock Screen prev/next buttons to ±15s skip (matches Classic Today for iOS Lock Screen & AirPods).
    safeSet('previoustrack', () => this.skip(-15));
    safeSet('nexttrack', () => this.skip(15));
    safeSet('seekto', (details) => {
      if (!this.audio || typeof details.seekTime !== 'number' || !Number.isFinite(details.seekTime)) return;
      if (details.fastSeek && typeof this.audio.fastSeek === 'function') {
        const clamped = Math.max(0, this.duration > 0 ? Math.min(details.seekTime, this.duration) : details.seekTime);
        try {
          this.audio.fastSeek(clamped);
          this.currentTime = clamped;
          this.syncPositionState(true);
          this.saveCurrentProgress(true);
          return;
        } catch {
          // Fall through to standard seek.
        }
      }
      this.seek(details.seekTime);
    });
  }
}

export const audioStore = new AudioPlayerStore();
