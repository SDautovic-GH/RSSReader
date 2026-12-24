<script lang="ts">
  import Icon from './Icon.svelte';
  import { isSafeHttpUrl } from '../lib/sanitize';
  import { appStore } from '../state/app.svelte';
  import type { PodcastSearchResult } from '../types';

  let dialogEl: HTMLDialogElement | undefined = $state();
  let searchInputEl: HTMLInputElement | undefined = $state();
  let pressedOutside = false;

  let query = $state('');
  let rssUrl = $state('');
  let searching = $state(false);
  let subscribingUrl = $state('');
  let errorMsg = $state('');
  let results = $state<PodcastSearchResult[]>([]);
  let searchedOnce = $state(false);

  const subscribedUrls = $derived(new Set(appStore.podcastShows.map((s) => s.feedUrl)));

  $effect(() => {
    if (!dialogEl) return;
    if (appStore.addPodcastOpen && !dialogEl.open) {
      errorMsg = '';
      results = [];
      searchedOnce = false;
      query = appStore.addPodcastPrefill?.query || '';
      rssUrl = appStore.addPodcastPrefill?.url || '';
      dialogEl.showModal();
      setTimeout(() => searchInputEl?.focus(), 40);
      if (query) void runSearch();
    } else if (!appStore.addPodcastOpen && dialogEl.open) {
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
    subscribingUrl = '';
    errorMsg = '';
    appStore.closeAddPodcast();
  }

  async function runSearch(event?: SubmitEvent): Promise<void> {
    event?.preventDefault();
    const term = query.trim();
    if (!term || searching) return;
    searching = true;
    errorMsg = '';
    searchedOnce = true;
    const res = await appStore.searchPodcasts(term);
    searching = false;
    if (!res.ok) {
      results = [];
      errorMsg = res.error || 'Could not search podcasts.';
      return;
    }
    results = res.results ?? [];
  }

  async function subscribe(url: string): Promise<void> {
    if (!url || subscribingUrl) return;
    if (!isSafeHttpUrl(url)) {
      errorMsg = 'Enter a valid http(s) Podcast RSS URL.';
      return;
    }
    subscribingUrl = url;
    errorMsg = '';
    const res = await appStore.subscribePodcast(url);
    subscribingUrl = '';
    if (!res.ok) {
      errorMsg = res.error || 'Could not subscribe to podcast.';
      return;
    }
    if (url === rssUrl.trim()) rssUrl = '';
  }

  function handleRssSubmit(event: SubmitEvent): void {
    event.preventDefault();
    void subscribe(rssUrl.trim());
  }
</script>

<dialog
  bind:this={dialogEl}
  class="sheet-dialog"
  aria-labelledby="add-podcast-title"
  {...({ closedby: 'any' } as Record<string, string>)}
  onclose={handleClose}
  onpointerdown={handlePointerDown}
  onpointerup={handlePointerUp}
>
  <div class="sheet-body">
    <header class="sheet-header">
      <h1 id="add-podcast-title" class="sheet-title">Add Podcast</h1>
      <button
        type="button"
        class="close-btn"
        onclick={() => dialogEl?.close()}
        aria-label="Close"
      >
        <Icon name="x" size={18} />
      </button>
    </header>

    <form class="inline-row" onsubmit={runSearch}>
      <input
        bind:this={searchInputEl}
        type="search"
        placeholder="Search podcasts by name…"
        bind:value={query}
      />
      <button type="submit" class="btn-primary" disabled={searching || !query.trim()}>
        {searching ? 'Searching…' : 'Search'}
      </button>
    </form>

    {#if errorMsg}
      <p class="form-error" role="alert">{errorMsg}</p>
    {/if}

    <div class="results-area">
      {#if results.length > 0}
        {#each results as r (r.feedUrl)}
          <div class="result-row">
            {#if r.artwork && isSafeHttpUrl(r.artwork)}
              <img src={r.artwork} alt="" class="result-art" loading="lazy" referrerpolicy="no-referrer" />
            {:else}
              <div class="result-art fallback" aria-hidden="true">
                <Icon name="podcast" size={20} />
              </div>
            {/if}
            <div class="result-copy">
              <p class="result-title">{r.title}</p>
              <p class="result-sub">{r.author}{r.genre ? ` · ${r.genre}` : ''}</p>
            </div>
            <button
              type="button"
              class={['sub-btn', !subscribedUrls.has(r.feedUrl) && 'is-primary']}
              disabled={subscribedUrls.has(r.feedUrl) || subscribingUrl === r.feedUrl}
              onclick={() => void subscribe(r.feedUrl)}
            >
              {subscribedUrls.has(r.feedUrl)
                ? 'Subscribed'
                : subscribingUrl === r.feedUrl
                  ? 'Adding…'
                  : 'Subscribe'}
            </button>
          </div>
        {/each}
      {:else if searchedOnce && !searching && !errorMsg}
        <p class="hint">No podcasts found. Try pasting the RSS URL below.</p>
      {/if}
    </div>

    <form class="rss-section" onsubmit={handleRssSubmit}>
      <label class="field-label" for="podcast-rss-url">Or paste a Podcast RSS URL</label>
      <div class="inline-row">
        <input
          id="podcast-rss-url"
          type="url"
          placeholder="https://feeds.example.com/podcast.xml"
          bind:value={rssUrl}
        />
        <button type="submit" class="btn-primary" disabled={Boolean(subscribingUrl) || !rssUrl.trim()}>
          {subscribingUrl === rssUrl.trim() && rssUrl.trim() ? 'Adding…' : 'Subscribe'}
        </button>
      </div>
    </form>

    <footer class="sheet-actions">
      <button type="button" class="btn-secondary" onclick={() => dialogEl?.close()}>
        Done
      </button>
    </footer>
  </div>
</dialog>

<style>
  .sheet-dialog {
    width: min(calc(100vw - 28px), 520px);
    max-height: min(86vh, 680px);
    padding: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background-color: var(--bg-canvas);
    color: var(--text-1);
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
    overflow-y: auto;
  }

  .sheet-dialog::backdrop {
    background-color: rgba(0, 0, 0, 0.62);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
  }

  @media (prefers-reduced-motion: no-preference) {
    .sheet-dialog[open] {
      transition: opacity 160ms cubic-bezier(0.2, 0.8, 0.2, 1),
        transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    @starting-style {
      .sheet-dialog[open] {
        opacity: 0;
        transform: translateY(6px) scale(0.985);
      }
    }
  }

  .sheet-body {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 20px 22px 22px;
  }

  .sheet-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-block-end: 10px;
    border-block-end: 1px solid var(--hairline);
  }

  .sheet-title {
    font-size: 18px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }

  .close-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    border-radius: var(--radius-pill);
    color: var(--text-3);
  }

  .close-btn:hover {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .inline-row {
    display: flex;
    gap: 8px;
  }

  .inline-row input {
    flex: 1;
    min-width: 0;
    min-height: 40px;
    padding: 8px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    background-color: var(--bg-elevated);
    color: var(--text-1);
    font-size: 14.5px;
  }

  .inline-row input:focus {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .results-area {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 280px;
    overflow-y: auto;
  }

  .result-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px;
    border-radius: var(--radius-sm);
    background-color: var(--bg-elevated);
    border: 1px solid var(--hairline);
  }

  .result-art {
    width: 44px;
    height: 44px;
    border-radius: 8px;
    object-fit: cover;
    flex-shrink: 0;
    background-color: var(--bg-subtle);
  }

  .result-art.fallback {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-3);
  }

  .result-copy {
    flex: 1;
    min-width: 0;
  }

  .result-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .result-sub {
    font-size: 12px;
    color: var(--text-3);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sub-btn {
    min-height: 32px;
    padding-inline: 12px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border);
    font-size: 12.5px;
    font-weight: 600;
    color: var(--text-2);
    flex-shrink: 0;
  }

  .sub-btn.is-primary {
    background-color: var(--accent);
    border-color: var(--accent);
    color: #ffffff;
  }

  .sub-btn:disabled {
    opacity: 0.65;
    cursor: default;
  }

  .rss-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-block-start: 12px;
    border-block-start: 1px solid var(--hairline);
  }

  .field-label {
    font-size: 12.5px;
    color: var(--text-3);
  }

  .hint {
    font-size: 13px;
    color: var(--text-3);
    padding: 6px 2px;
  }

  .form-error {
    padding: 8px 12px;
    border-radius: var(--radius-sm);
    background-color: var(--danger-bg);
    color: var(--danger);
    font-size: 13px;
  }

  .sheet-actions {
    display: flex;
    justify-content: flex-end;
  }

  .btn-secondary,
  .btn-primary {
    min-height: 38px;
    padding-inline: 16px;
    border-radius: var(--radius-pill);
    font-size: 14px;
    font-weight: 600;
    flex-shrink: 0;
  }

  .btn-secondary {
    border: 1px solid var(--border);
    color: var(--text-2);
  }

  .btn-primary {
    background-color: var(--accent);
    color: #ffffff;
  }

  .btn-primary:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
