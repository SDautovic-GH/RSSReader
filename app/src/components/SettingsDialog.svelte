<script lang="ts">
  import Icon from './Icon.svelte';
  import { exportFeedsToOpml, parseOpmlFeeds } from '../lib/feedShortcuts';
  import { appStore } from '../state/app.svelte';
  import type { ExcerptLines, Feed, PodcastShow, TextScale, ThemeMode } from '../types';

  let dialogEl: HTMLDialogElement | undefined = $state();
  let fileInputEl: HTMLInputElement | undefined = $state();
  let pressedOutside = false;
  let mainTab = $state<'settings' | 'library'>('settings');
  let subTab = $state<'feeds' | 'podcasts'>('feeds');

  const sortedFeeds = $derived(
    [...appStore.feeds].sort((a, b) => {
      const cat = (a.category || 'General').localeCompare(b.category || 'General');
      return cat !== 0 ? cat : a.name.localeCompare(b.name);
    }),
  );

  const sortedPodcasts = $derived(
    [...appStore.podcastShows].sort((a, b) => a.title.localeCompare(b.title)),
  );

  function confirmDeleteFeed(feed: Feed): void {
    if (confirm(`Remove "${feed.name}"?`)) {
      void appStore.deleteFeed(feed);
    }
  }

  function confirmUnsubscribePodcast(show: PodcastShow): void {
    if (confirm(`Unsubscribe from "${show.title}"?`)) {
      void appStore.unsubscribePodcast(show);
    }
  }

  function openPodcastShow(showId: string): void {
    dialogEl?.close();
    appStore.selectedPodcastId = showId;
    appStore.setView('podcasts');
  }

  function handleExportOpml(): void {
    const xml = exportFeedsToOpml(appStore.feeds);
    const blob = new Blob([xml], { type: 'text/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'brief-subscriptions.opml';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportOpml(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    const entries = parseOpmlFeeds(text);
    input.value = '';
    if (entries.length === 0) {
      appStore.notify('No feeds found in OPML file');
      return;
    }
    await appStore.importOpmlFeeds(entries);
  }

  const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
    { value: 'system', label: 'Auto' },
    { value: 'dark', label: 'Dark' },
    { value: 'light', label: 'Light' },
  ];

  const SCALE_OPTIONS: { value: TextScale; label: string }[] = [
    { value: 'compact', label: 'Compact' },
    { value: 'default', label: 'Default' },
    { value: 'comfortable', label: 'Large' },
    { value: 'large', label: 'XL' },
  ];

  const EXCERPT_OPTIONS: { value: ExcerptLines; label: string }[] = [
    { value: 0, label: 'Off' },
    { value: 2, label: '2 lines' },
    { value: 4, label: '4 lines' },
  ];

  $effect(() => {
    if (!dialogEl) return;
    if (appStore.settingsOpen && !dialogEl.open) {
      dialogEl.showModal();
    } else if (!appStore.settingsOpen && dialogEl.open) {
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
    appStore.closeSettings();
  }
</script>

<dialog
  bind:this={dialogEl}
  class="settings-dialog"
  aria-labelledby="settings-title"
  {...({ closedby: 'any' } as Record<string, string>)}
  onclose={handleClose}
  onpointerdown={handlePointerDown}
  onpointerup={handlePointerUp}
>
  <div class="settings-body">
    <header class="settings-header">
      <h1 id="settings-title" class="settings-title">Settings</h1>
      <button
        type="button"
        class="close-btn"
        onclick={() => dialogEl?.close()}
        aria-label="Close settings"
      >
        <Icon name="x" size={18} />
      </button>
    </header>

    <div class="main-tabs" role="tablist" aria-label="Settings sections">
      <button
        type="button"
        role="tab"
        class={['main-tab-btn', mainTab === 'settings' && 'active']}
        aria-selected={mainTab === 'settings'}
        onclick={() => (mainTab = 'settings')}
      >
        Settings
      </button>
      <button
        type="button"
        role="tab"
        class={['main-tab-btn', mainTab === 'library' && 'active']}
        aria-selected={mainTab === 'library'}
        onclick={() => (mainTab = 'library')}
      >
        Feeds & Podcasts
      </button>
    </div>

    {#if mainTab === 'settings'}
      <section class="group">
        <h2 class="group-title">Appearance</h2>

        <div class="setting-row">
          <span class="setting-label">Theme</span>
          <div class="segmented" role="group" aria-label="Theme">
            {#each THEME_OPTIONS as opt (opt.value)}
              <button
                type="button"
                class={['seg-btn', appStore.theme === opt.value && 'active']}
                aria-pressed={appStore.theme === opt.value}
                onclick={() => appStore.setTheme(opt.value)}
              >
                {opt.label}
              </button>
            {/each}
          </div>
        </div>

        <div class="setting-row">
          <span class="setting-label">Text Size</span>
          <div class="segmented" role="group" aria-label="Text size">
            {#each SCALE_OPTIONS as opt (opt.value)}
              <button
                type="button"
                class={['seg-btn', appStore.textScale === opt.value && 'active']}
                aria-pressed={appStore.textScale === opt.value}
                onclick={() => appStore.setTextScale(opt.value)}
              >
                {opt.label}
              </button>
            {/each}
          </div>
        </div>
      </section>

      <section class="group">
        <h2 class="group-title">Cards</h2>

        <div class="setting-row">
          <span class="setting-label">Show Pictures</span>
          <div class="segmented" role="group" aria-label="Show pictures">
            <button
              type="button"
              class={['seg-btn', appStore.showImages && 'active']}
              aria-pressed={appStore.showImages}
              onclick={() => appStore.setShowImages(true)}
            >
              On
            </button>
            <button
              type="button"
              class={['seg-btn', !appStore.showImages && 'active']}
              aria-pressed={!appStore.showImages}
              onclick={() => appStore.setShowImages(false)}
            >
              Off
            </button>
          </div>
        </div>

        <div class="setting-row">
          <span class="setting-label">Preview Excerpt</span>
          <div class="segmented" role="group" aria-label="Preview excerpt length">
            {#each EXCERPT_OPTIONS as opt (opt.value)}
              <button
                type="button"
                class={['seg-btn', appStore.excerptLines === opt.value && 'active']}
                aria-pressed={appStore.excerptLines === opt.value}
                onclick={() => appStore.setExcerptLines(opt.value)}
              >
                {opt.label}
              </button>
            {/each}
          </div>
        </div>
      </section>

      <section class="group">
        <h2 class="group-title">Audio</h2>

        <div class="setting-row">
          <span class="setting-label">Show Played Episodes</span>
          <div class="segmented" role="group" aria-label="Show played episodes">
            <button
              type="button"
              class={['seg-btn', appStore.showPlayedAudio && 'active']}
              aria-pressed={appStore.showPlayedAudio}
              onclick={() => (appStore.showPlayedAudio = true)}
            >
              On
            </button>
            <button
              type="button"
              class={['seg-btn', !appStore.showPlayedAudio && 'active']}
              aria-pressed={!appStore.showPlayedAudio}
              onclick={() => (appStore.showPlayedAudio = false)}
            >
              Off
            </button>
          </div>
        </div>
      </section>

      <section class="group">
        <h2 class="group-title">Account</h2>

        <div class="account-meta">
          <p class="account-email">{appStore.user?.email || 'Not signed in'}</p>
          <p class="account-counts">
            {appStore.readLaterRaw.length} Read Later ·
            {appStore.savedRaw.length} Saved · {appStore.voiceQueueRaw.length} Listen Later
          </p>
        </div>

        <div class="account-actions">
          <button
            type="button"
            class="action-btn"
            onclick={() => appStore.refresh()}
            disabled={appStore.syncStatus === 'syncing' || !appStore.user}
          >
            <Icon name="refresh" size={16} />
            <span>{appStore.syncStatus === 'syncing' ? 'Syncing…' : 'Refresh Now'}</span>
          </button>

          {#if appStore.user && appStore.mode === 'cloud'}
            <button type="button" class="action-btn danger" onclick={() => appStore.signOut()}>
              <Icon name="log-out" size={16} />
              <span>Sign Out</span>
            </button>
          {/if}
        </div>
      </section>
    {:else}
      <section class="group">
        <div class="segmented sub-switcher" role="group" aria-label="Subscription type">
          <button
            type="button"
            class={['seg-btn', 'flex-1', subTab === 'feeds' && 'active']}
            aria-pressed={subTab === 'feeds'}
            onclick={() => (subTab = 'feeds')}
          >
            Feeds ({appStore.feeds.length})
          </button>
          <button
            type="button"
            class={['seg-btn', 'flex-1', subTab === 'podcasts' && 'active']}
            aria-pressed={subTab === 'podcasts'}
            onclick={() => (subTab = 'podcasts')}
          >
            Podcasts ({appStore.podcastShows.length})
          </button>
        </div>

        {#if subTab === 'feeds'}
          <div class="account-actions">
            <button
              type="button"
              class="action-btn is-accent"
              onclick={() => {
                dialogEl?.close();
                appStore.openAddFeed();
              }}
            >
              <Icon name="plus" size={15} />
              <span>Add Feed</span>
            </button>
            <button type="button" class="action-btn" onclick={handleExportOpml} disabled={appStore.feeds.length === 0}>
              <span>Export OPML</span>
            </button>
            <button type="button" class="action-btn" onclick={() => fileInputEl?.click()}>
              <span>Import OPML</span>
            </button>
            <input
              bind:this={fileInputEl}
              type="file"
              accept=".opml,.xml,text/xml,application/xml"
              class="sr-only-input"
              onchange={handleImportOpml}
            />
          </div>

          <div class="sub-list" aria-label="Subscribed feeds">
            {#if sortedFeeds.length === 0}
              <p class="sub-empty">No feeds yet. Tap Add Feed to subscribe.</p>
            {:else}
              {#each sortedFeeds as feed (feed.url)}
                <div class="sub-row">
                  <div class="sub-copy">
                    <span class="sub-name">{feed.name}</span>
                    <span class="sub-meta">{feed.category || 'General'}</span>
                  </div>
                  <div class="sub-actions">
                    <button
                      type="button"
                      class="sub-icon-btn"
                      aria-label={`Edit ${feed.name}`}
                      title="Edit feed"
                      onclick={() => {
                        dialogEl?.close();
                        appStore.openEditFeed(feed);
                      }}
                    >
                      <Icon name="edit" size={14} />
                    </button>
                    <button
                      type="button"
                      class="sub-icon-btn is-danger"
                      aria-label={`Remove ${feed.name}`}
                      title="Remove feed"
                      onclick={() => confirmDeleteFeed(feed)}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                </div>
              {/each}
            {/if}
          </div>
        {:else}
          <div class="account-actions">
            <button
              type="button"
              class="action-btn is-accent"
              onclick={() => {
                dialogEl?.close();
                appStore.openAddPodcast();
              }}
            >
              <Icon name="plus" size={15} />
              <span>Add Podcast</span>
            </button>
          </div>

          <div class="sub-list" aria-label="Subscribed podcasts">
            {#if sortedPodcasts.length === 0}
              <p class="sub-empty">No podcasts subscribed yet. Tap Add Podcast to subscribe.</p>
            {:else}
              {#each sortedPodcasts as show (show.id)}
                <div class="sub-row">
                  <button
                    type="button"
                    class="sub-open-btn"
                    onclick={() => openPodcastShow(show.id)}
                  >
                    <span class="sub-name">{show.title}</span>
                    <span class="sub-meta">{show.author || show.feedUrl}</span>
                  </button>
                  <div class="sub-actions">
                    <select
                      class="intro-select"
                      aria-label={`Intro skip for ${show.title}`}
                      title="Auto-skip intro on new episodes"
                      value={String(appStore.getPodcastIntroSkip(show.id))}
                      onchange={(e) =>
                        appStore.setPodcastIntroSkip(
                          show.id,
                          Number((e.currentTarget as HTMLSelectElement).value),
                        )}
                    >
                      <option value="0">Intro 0s</option>
                      <option value="15">Skip 15s</option>
                      <option value="30">Skip 30s</option>
                      <option value="60">Skip 60s</option>
                    </select>
                    <button
                      type="button"
                      class="sub-icon-btn is-danger"
                      aria-label={`Unsubscribe from ${show.title}`}
                      title="Unsubscribe"
                      onclick={() => confirmUnsubscribePodcast(show)}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                </div>
              {/each}
            {/if}
          </div>
        {/if}
      </section>
    {/if}
  </div>
</dialog>

<style>
  .settings-dialog {
    width: min(calc(100vw - 24px), 520px);
    max-height: min(88vh, 760px);
    padding: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background-color: var(--bg-canvas);
    color: var(--text-1);
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.48);
    overflow-y: auto;
  }

  .settings-dialog::backdrop {
    background-color: rgba(0, 0, 0, 0.62);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
  }

  .settings-body {
    display: flex;
    flex-direction: column;
    gap: 20px;
    padding: 20px 22px 24px;
  }

  .settings-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-block-end: 12px;
    border-block-end: 1px solid var(--hairline);
  }

  .settings-title {
    font-size: 19px;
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

  .main-tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
    padding: 4px;
    border-radius: var(--radius-md);
    background-color: var(--bg-elevated);
    border: 1px solid var(--hairline);
  }

  .main-tab-btn {
    min-height: 36px;
    padding-inline: 10px;
    border-radius: var(--radius-sm);
    font-size: 13.5px;
    font-weight: 550;
    color: var(--text-3);
    white-space: nowrap;
  }

  .main-tab-btn:hover:not(.active) {
    color: var(--text-1);
  }

  .main-tab-btn.active {
    background-color: var(--accent-soft);
    color: var(--accent);
    font-weight: 650;
  }

  .sub-switcher {
    width: 100%;
  }

  .flex-1 {
    flex: 1;
  }

  .group {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .group-title {
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--text-3);
  }

  .setting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .setting-label {
    font-size: 14.5px;
    font-weight: 500;
    color: var(--text-1);
  }

  .segmented {
    display: inline-flex;
    padding: 3px;
    border-radius: var(--radius-sm);
    background-color: var(--bg-elevated);
    border: 1px solid var(--hairline);
    gap: 2px;
  }

  .seg-btn {
    min-height: 30px;
    padding-inline: 10px;
    border-radius: 6px;
    font-size: 12.5px;
    font-weight: 500;
    color: var(--text-3);
    white-space: nowrap;
  }

  .seg-btn:hover:not(.active) {
    color: var(--text-1);
  }

  .seg-btn.active {
    background-color: var(--accent-soft);
    color: var(--accent);
    font-weight: 600;
  }

  .account-meta {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px 14px;
    border-radius: var(--radius-md);
    background-color: var(--bg-elevated);
    border: 1px solid var(--hairline);
  }

  .account-email {
    font-size: 14px;
    font-weight: 600;
    color: var(--text-1);
    overflow-wrap: anywhere;
  }

  .account-counts {
    font-size: 12.5px;
    line-height: 1.45;
    color: var(--text-3);
  }

  .account-actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }

  .action-btn {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 38px;
    padding-inline: 14px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    font-size: 13.5px;
    font-weight: 550;
    color: var(--text-1);
  }

  .action-btn:hover:not(:disabled) {
    background-color: var(--bg-subtle);
  }

  .action-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .action-btn.is-accent {
    background-color: var(--accent-soft);
    border-color: var(--accent);
    color: var(--accent);
  }

  .action-btn.danger {
    color: var(--danger);
    border-color: var(--danger-bg);
    background-color: var(--danger-bg);
  }

  .sub-list {
    display: flex;
    flex-direction: column;
    max-height: 360px;
    overflow-y: auto;
    border: 1px solid var(--hairline);
    border-radius: var(--radius-md);
    background-color: var(--bg-elevated);
  }

  .sub-empty {
    padding: 16px;
    font-size: 13px;
    color: var(--text-3);
    text-align: center;
  }

  .sub-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-block-end: 1px solid var(--hairline);
  }

  .sub-row:last-child {
    border-block-end: none;
  }

  .sub-copy,
  .sub-open-btn {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
    text-align: start;
  }

  .sub-name {
    font-size: 13.5px;
    font-weight: 600;
    color: var(--text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sub-meta {
    font-size: 12px;
    color: var(--text-3);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sub-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .sub-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    border-radius: var(--radius-pill);
    color: var(--text-3);
  }

  .sub-icon-btn:hover {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .sub-icon-btn.is-danger:hover {
    background-color: var(--danger-bg);
    color: var(--danger);
  }

  .intro-select {
    min-height: 28px;
    padding: 2px 6px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border);
    background-color: var(--bg-canvas);
    color: var(--text-2);
    font-size: 12px;
    cursor: pointer;
  }

  .sr-only-input {
    display: none;
  }
</style>
