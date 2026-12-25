<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte';
  import { formatRelativeTime } from '../lib/sanitize';
  import { appStore } from '../state/app.svelte';
  import type { PodcastEpisode, SearchScope, Story, VoiceQueueItem } from '../types';

  let dialogEl: HTMLDialogElement | undefined = $state();
  let inputEl: HTMLInputElement | undefined = $state();
  let pressedOutside = false;

  let query = $state('');
  let scope = $state<SearchScope>('all');

  const SCOPES: { id: SearchScope; label: string; icon: IconName }[] = [
    { id: 'all', label: 'All', icon: 'search' },
    { id: 'unread', label: 'Unread', icon: 'inbox' },
    { id: 'later', label: 'Later', icon: 'bookmark' },
    { id: 'saved', label: 'Saved', icon: 'star' },
    { id: 'listen', label: 'Listen', icon: 'headphones' },
    { id: 'podcasts', label: 'Podcasts', icon: 'podcast' },
  ];

  interface SearchResult {
    key: string;
    kind: 'story' | 'voice' | 'podcast';
    title: string;
    subtitle: string;
    time: string;
    badge: string;
    story?: Story;
    voice?: VoiceQueueItem;
    episode?: PodcastEpisode;
  }

  $effect(() => {
    if (!dialogEl) return;
    if (appStore.searchOpen && !dialogEl.open) {
      dialogEl.showModal();
      setTimeout(() => inputEl?.focus(), 40);
    } else if (!appStore.searchOpen && dialogEl.open) {
      dialogEl.close();
    }
  });

  function isOutside(event: PointerEvent, dlg: HTMLDialogElement): boolean {
    const r = dlg.getBoundingClientRect();
    return (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    );
  }

  function handlePointerDown(event: PointerEvent): void {
    if (!dialogEl || 'closedBy' in HTMLDialogElement.prototype) return;
    pressedOutside = isOutside(event, dialogEl);
  }

  function handlePointerUp(event: PointerEvent): void {
    if (!dialogEl || 'closedBy' in HTMLDialogElement.prototype) return;
    if (pressedOutside && isOutside(event, dialogEl)) {
      dialogEl.close();
    }
    pressedOutside = false;
  }

  function handleClose(): void {
    if (dialogEl) dialogEl.returnValue = '';
    appStore.closeSearch();
  }

  function matches(q: string, fields: Array<string | undefined>): boolean {
    if (!q) return true;
    return fields.some((f) => f && f.toLowerCase().includes(q));
  }

  const results = $derived.by<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    const out: SearchResult[] = [];

    if (scope === 'all' || scope === 'unread') {
      const list = [...appStore.stories]
        .filter((s) => (scope === 'unread' ? !appStore.isStoryReadLink(s.link) : true))
        .filter((s) => matches(q, [s.title, s.source, s.author, s.excerpt]))
        .sort((a, b) => b.publishedAt - a.publishedAt)
        .slice(0, 24);
      for (const s of list) {
        out.push({
          key: `s:${s.link}`,
          kind: 'story',
          title: s.title,
          subtitle: s.source || s.author,
          time: formatRelativeTime(s.publishedAt),
          badge: appStore.isStoryReadLink(s.link) ? 'Read' : 'Unread',
          story: s,
        });
      }
    }

    if (scope === 'all' || scope === 'later') {
      for (const i of appStore.readLaterItems) {
        if (!matches(q, [i.title, i.source, i.author, i.excerpt])) continue;
        const ts = i.timestamp ? Date.parse(String(i.timestamp)) : 0;
        out.push({
          key: `rl:${i.link}`,
          kind: 'story',
          title: i.title,
          subtitle: i.source || 'Read Later',
          time: formatRelativeTime(ts),
          badge: 'Later',
          story: {
            id: `b:${i.link}`,
            link: i.link,
            title: i.title,
            source: i.source,
            feedUrl: i.feedUrl,
            category: '',
            author: i.author,
            excerpt: i.excerpt,
            body: i.body,
            bodyExtracted: Boolean(i.body),
            image: i.image,
            audioUrl: '',
            publishedAt: ts || Date.now(),
            fetchedAt: Date.now(),
          },
        });
      }
    }

    if (scope === 'all' || scope === 'saved') {
      for (const i of appStore.savedItems) {
        if (!matches(q, [i.title, i.source, i.author, i.excerpt])) continue;
        const ts = i.timestamp ? Date.parse(String(i.timestamp)) : 0;
        out.push({
          key: `sv:${i.link}`,
          kind: 'story',
          title: i.title,
          subtitle: i.source || 'Saved',
          time: formatRelativeTime(ts),
          badge: 'Saved',
          story: {
            id: `b:${i.link}`,
            link: i.link,
            title: i.title,
            source: i.source,
            feedUrl: i.feedUrl,
            category: '',
            author: i.author,
            excerpt: i.excerpt,
            body: i.body,
            bodyExtracted: Boolean(i.body),
            image: i.image,
            audioUrl: '',
            publishedAt: ts || Date.now(),
            fetchedAt: Date.now(),
          },
        });
      }
    }

    if (scope === 'all' || scope === 'listen') {
      for (const v of appStore.voiceQueueItems) {
        if (!matches(q, [v.title, v.source, v.author, v.excerpt])) continue;
        out.push({
          key: `v:${v.id}`,
          kind: 'voice',
          title: v.title,
          subtitle: v.source || 'Listen Later',
          time: '',
          badge: 'Listen',
          voice: v,
        });
      }
    }

    if (scope === 'all' || scope === 'podcasts') {
      for (const ep of appStore.podcastEpisodes) {
        if (!matches(q, [ep.title, ep.showTitle, ep.podcastTitle, ep.excerpt])) continue;
        out.push({
          key: `p:${ep.podcastId}:${ep.id}`,
          kind: 'podcast',
          title: ep.title,
          subtitle: ep.showTitle || ep.podcastTitle || 'Podcast',
          time: formatRelativeTime(ep.publishedAt),
          badge: 'Podcast',
          episode: ep,
        });
      }
    }

    return out.slice(0, 40);
  });

  function handleScopeWheel(e: WheelEvent): void {
    const el = e.currentTarget as HTMLElement;
    if (el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
  }

  function selectResult(res: SearchResult): void {
    dialogEl?.close();
    if (res.kind === 'story' && res.story) {
      appStore.openStory(res.story);
    } else if (res.kind === 'voice' && res.voice) {
      appStore.setView('listen-later');
      if (res.voice.audioUrl) appStore.playVoiceItem(res.voice);
    } else if (res.kind === 'podcast' && res.episode) {
      appStore.setView('podcasts');
      if (res.episode.audioUrl) appStore.playEpisode(res.episode);
    }
  }
</script>

<dialog
  bind:this={dialogEl}
  class="search-dialog"
  aria-label="Search Brief"
  {...({ closedby: 'any' } as Record<string, string>)}
  onclose={handleClose}
  onpointerdown={handlePointerDown}
  onpointerup={handlePointerUp}
>
  <div class="search-inner">
    <div class="search-input-row">
      <input
        bind:this={inputEl}
        type="search"
        placeholder="Search stories & podcasts…"
        autocomplete="off"
        bind:value={query}
      />
      <button type="button" class="done-btn" onclick={() => dialogEl?.close()}>
        Done
      </button>
    </div>

    <div class="scope-row" role="group" aria-label="Search scope" onwheel={handleScopeWheel}>
      {#each SCOPES as s (s.id)}
        <button
          type="button"
          class={['scope-chip', scope === s.id && 'active']}
          aria-pressed={scope === s.id}
          onclick={(e) => {
            scope = s.id;
            (e.currentTarget as HTMLElement).scrollIntoView({
              inline: 'nearest',
              block: 'nearest',
              behavior: 'smooth',
            });
          }}
        >
          <Icon name={s.icon} size={13} />
          <span>{s.label}</span>
        </button>
      {/each}
    </div>

    <div class="results-list">
      {#if results.length === 0}
        <p class="empty-msg">
          {query.trim() ? `No matches for "${query.trim()}".` : 'Nothing in this scope yet.'}
        </p>
      {:else}
        {#each results as res (res.key)}
          <button type="button" class="res-item" onclick={() => selectResult(res)}>
            <div class="res-main">
              <span class="res-title">{res.title}</span>
              <span class="res-meta">
                {res.subtitle}{res.time ? ` · ${res.time}` : ''}
              </span>
            </div>
            <span class="res-badge">{res.badge}</span>
          </button>
        {/each}
      {/if}
    </div>
  </div>
</dialog>

<style>
  .search-dialog {
    width: min(calc(100vw - 20px), 560px);
    max-height: min(76vh, 640px);
    margin: min(12vh, 96px) auto auto;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background-color: var(--bg-canvas);
    color: var(--text-1);
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55);
    overflow: hidden;
  }

  .search-dialog::backdrop {
    background-color: rgba(0, 0, 0, 0.62);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
  }

  @media (prefers-reduced-motion: no-preference) {
    .search-dialog[open] {
      transition: opacity 160ms cubic-bezier(0.2, 0.8, 0.2, 1),
        transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    @starting-style {
      .search-dialog[open] {
        opacity: 0;
        transform: translateY(6px) scale(0.985);
      }
    }
  }

  .search-inner {
    display: flex;
    flex-direction: column;
    min-width: 0;
    max-height: min(76vh, 640px);
    padding: 14px 14px 10px;
    gap: 10px;
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .search-dialog {
      margin: max(12px, calc(env(safe-area-inset-top, 0px) + 8px)) auto auto;
      max-height: min(82dvh, 640px);
    }

    .search-inner {
      max-height: min(82dvh, 640px);
    }
  }

  .search-input-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .search-input-row input {
    flex: 1;
    min-width: 0;
    min-height: 40px;
    padding: 8px 14px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border);
    background-color: var(--bg-elevated);
    color: var(--text-1);
    font-size: 16px;
  }

  .search-input-row input:focus {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .done-btn {
    min-height: 36px;
    padding-inline: 10px;
    font-size: 15px;
    font-weight: 600;
    color: var(--accent);
    flex-shrink: 0;
  }

  .scope-row {
    display: flex;
    gap: 6px;
    width: 100%;
    min-width: 0;
    overflow-x: auto;
    overflow-y: hidden;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-x;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
    padding-block: 2px 4px;
    flex-shrink: 0;
  }

  .scope-row::-webkit-scrollbar {
    display: none;
  }

  .scope-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 30px;
    padding-inline: 10px;
    border-radius: var(--radius-pill);
    background-color: var(--bg-elevated);
    border: 1px solid var(--hairline);
    color: var(--text-2);
    font-size: 13.5px;
    font-weight: 550;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .scope-chip.active {
    background-color: var(--accent-soft);
    border-color: var(--accent);
    color: var(--accent);
  }

  .results-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-block: 4px;
  }

  .res-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    padding: 10px 8px;
    border-radius: var(--radius-sm);
    text-align: start;
  }

  .res-item:hover {
    background-color: var(--bg-subtle);
  }

  .res-main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .res-title {
    font-size: calc(16px * var(--app-zoom, 1));
    font-weight: 600;
    color: var(--text-1);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .res-meta {
    font-size: calc(13px * var(--app-zoom, 1));
    color: var(--text-3);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .res-badge {
    font-size: 11px;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: var(--radius-pill);
    background-color: var(--bg-elevated);
    color: var(--text-3);
    flex-shrink: 0;
  }

  .empty-msg {
    padding: 28px 12px;
    text-align: center;
    font-size: 15px;
    color: var(--text-3);
  }
</style>
