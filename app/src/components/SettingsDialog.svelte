<script lang="ts">
  import Icon from './Icon.svelte';
  import { exportFeedsToOpml, parseOpmlFeeds } from '../lib/feedShortcuts';
  import { appStore } from '../state/app.svelte';
  import type { ExcerptLines, TextScale, ThemeMode } from '../types';

  let dialogEl: HTMLDialogElement | undefined = $state();
  let fileInputEl: HTMLInputElement | undefined = $state();
  let pressedOutside = false;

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
      <h2 class="group-title">Account & Library</h2>

      <div class="account-meta">
        <p class="account-email">{appStore.user?.email || 'Not signed in'}</p>
        <p class="account-counts">
          {appStore.feeds.length} feeds · {appStore.readLaterRaw.length} Read Later ·
          {appStore.savedRaw.length} Saved · {appStore.voiceQueueRaw.length} Listen Later ·
          {appStore.podcastShows.length} Podcasts
        </p>
      </div>

      <div class="account-actions">
        <button
          type="button"
          class="action-btn"
          onclick={() => {
            dialogEl?.close();
            appStore.openAddFeed();
          }}
        >
          <Icon name="plus" size={16} />
          <span>Add Feed</span>
        </button>

        <button
          type="button"
          class="action-btn"
          onclick={() => {
            dialogEl?.close();
            appStore.openAddPodcast();
          }}
        >
          <Icon name="podcast" size={16} />
          <span>Add Podcast</span>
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
  </div>
</dialog>

<style>
  .settings-dialog {
    width: min(calc(100vw - 28px), 460px);
    max-height: min(86vh, 720px);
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

  .action-btn.danger {
    color: var(--danger);
    border-color: var(--danger-bg);
    background-color: var(--danger-bg);
  }

  .sr-only-input {
    display: none;
  }
</style>
