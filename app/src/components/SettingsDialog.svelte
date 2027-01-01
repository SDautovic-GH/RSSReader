<script lang="ts">
  import Icon from './Icon.svelte';
  import { exportFeedsToOpml, parseOpmlFeeds } from '../lib/feedShortcuts';
  import { formatRelativeTime } from '../lib/sanitize';
  import { APP_VERSION } from '../lib/version';
  import { appStore } from '../state/app.svelte';
  import type {
    Feed,
    LineSpacing,
    PictureMode,
    PodcastShow,
    ReadingWidth,
    TextScale,
    ThemeMode,
  } from '../types';

  type SettingsSection = 'appearance' | 'reading' | 'audio' | 'feeds' | 'podcasts' | 'account';
  type NavIcon = 'contrast' | 'bookshelf' | 'headphones' | 'rss' | 'podcast' | 'settings';

  interface SectionMeta {
    id: SettingsSection;
    label: string;
    subtitle: string;
    icon: NavIcon;
  }

  const NAV_GROUPS: Array<{ label: string; items: SectionMeta[] }> = [
    {
      label: 'Preferences',
      items: [
        {
          id: 'appearance',
          label: 'Appearance',
          subtitle: 'Theme, zoom, typography, and icons.',
          icon: 'contrast',
        },
        {
          id: 'reading',
          label: 'Reading & Cards',
          subtitle: 'Top Stories, pictures, previews, sorting, and filters.',
          icon: 'bookshelf',
        },
        {
          id: 'audio',
          label: 'Voice & Audio',
          subtitle: 'Listen Later voice, playback, and private podcast RSS.',
          icon: 'headphones',
        },
      ],
    },
    {
      label: 'Library',
      items: [
        {
          id: 'feeds',
          label: 'Feeds',
          subtitle: 'Subscriptions, OPML backup, and section order.',
          icon: 'rss',
        },
        {
          id: 'podcasts',
          label: 'Podcasts',
          subtitle: 'Shows, intro skip, and subscriptions.',
          icon: 'podcast',
        },
      ],
    },
    {
      label: 'System',
      items: [
        {
          id: 'account',
          label: 'General & Account',
          subtitle: 'Background refresh, sync status, and defaults.',
          icon: 'settings',
        },
      ],
    },
  ];

  const ALL_SECTIONS = NAV_GROUPS.flatMap((g) => g.items);

  let dialogEl: HTMLDialogElement | undefined = $state();
  let fileInputEl: HTMLInputElement | undefined = $state();
  let detailScrollEl: HTMLDivElement | undefined = $state();
  let pressedOutside = false;
  let activeSection = $state<SettingsSection>('appearance');
  let mobileLevel = $state<'root' | 'detail'>('root');
  let muteInput = $state('');
  let feedCopied = $state(false);
  let copyTimer: ReturnType<typeof setTimeout> | null = null;

  const activeMeta = $derived(
    ALL_SECTIONS.find((s) => s.id === activeSection) ?? ALL_SECTIONS[0],
  );

  function selectSection(id: SettingsSection): void {
    activeSection = id;
    mobileLevel = 'detail';
    if (detailScrollEl) detailScrollEl.scrollTop = 0;
  }

  function countForSection(id: SettingsSection): number | null {
    if (id === 'feeds') return appStore.feeds.length;
    if (id === 'podcasts') return appStore.podcastShows.length;
    return null;
  }

  async function copyVoiceFeedUrl(): Promise<void> {
    if (!appStore.voiceFeedUrl) return;
    try {
      await navigator.clipboard.writeText(appStore.voiceFeedUrl);
      feedCopied = true;
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        feedCopied = false;
      }, 2000);
    } catch {
      appStore.notify('Could not copy link');
    }
  }

  function confirmRotateVoiceFeed(): void {
    if (
      window.confirm(
        'Rotate your private podcast RSS link? Existing podcast apps will need the new URL.',
      )
    ) {
      feedCopied = false;
      void appStore.loadVoiceFeedUrl(true);
    }
  }

  const feedsByFolder = $derived.by(() => {
    const map = new Map<string, Feed[]>();
    for (const f of appStore.feeds) {
      const cat = (f.category || 'General').trim() || 'General';
      const list = map.get(cat) ?? [];
      list.push(f);
      map.set(cat, list);
    }
    const orderIndex = new Map<string, number>();
    appStore.categoryOrder.forEach((name, idx) => orderIndex.set(name, idx));
    return Array.from(map.entries())
      .sort(([a], [b]) => {
        const ai = orderIndex.get(a);
        const bi = orderIndex.get(b);
        if (ai !== undefined && bi !== undefined) return ai - bi;
        if (ai !== undefined) return -1;
        if (bi !== undefined) return 1;
        return a.localeCompare(b);
      })
      .map(([folder, feeds]) => ({
        folder,
        feeds: [...feeds].sort((a, b) => a.name.localeCompare(b.name)),
      }));
  });

  const sortedPodcasts = $derived(
    [...appStore.podcastShows].sort((a, b) => a.title.localeCompare(b.title)),
  );

  function submitMuteWord(): void {
    const word = muteInput.trim();
    if (!word) return;
    appStore.addMuteWord(word);
    muteInput = '';
  }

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

  $effect(() => {
    if (!dialogEl) return;
    if (appStore.settingsOpen && !dialogEl.open) {
      mobileLevel = 'root';
      dialogEl.showModal();
    } else if (!appStore.settingsOpen && dialogEl.open) {
      dialogEl.close();
    }
  });

  $effect(() => {
    if (
      appStore.settingsOpen &&
      appStore.mode === 'cloud' &&
      !appStore.voiceFeedUrl &&
      !appStore.voiceFeedLoading &&
      !appStore.voiceFeedError
    ) {
      void appStore.loadVoiceFeedUrl(false);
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
    mobileLevel = 'root';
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
  <div class="settings-shell" data-mobile-level={mobileLevel}>
    <header class="settings-head">
      <div class="settings-head-left">
        <button
          type="button"
          class="settings-back-btn"
          onclick={() => (mobileLevel = 'root')}
          aria-label="Back to Settings"
        >
          <Icon name="chevron-left" size={18} />
          <span>Settings</span>
        </button>
        <h1 id="settings-title" class="settings-title">
          <span class="title-root">Settings</span>
        </h1>
      </div>
      <button
        type="button"
        class="settings-close"
        onclick={() => dialogEl?.close()}
        aria-label="Close settings"
      >
        <Icon name="x" size={18} />
      </button>
    </header>

    <div class="settings-body">
      <nav class="settings-nav" aria-label="Settings categories">
        {#each NAV_GROUPS as group (group.label)}
          <div class="nav-group">
            <span class="nav-group-label">{group.label}</span>
            <div class="nav-group-items">
              {#each group.items as item (item.id)}
                <button
                  type="button"
                  class="nav-item"
                  data-active={activeSection === item.id ? 'true' : 'false'}
                  aria-current={activeSection === item.id ? 'page' : undefined}
                  onclick={() => selectSection(item.id)}
                >
                  <span class="nav-icon"><Icon name={item.icon} size={17} /></span>
                  <span class="nav-label">{item.label}</span>
                  {#if countForSection(item.id) !== null}
                    <span class="nav-count">{countForSection(item.id)}</span>
                  {/if}
                  <span class="nav-chevron"><Icon name="chevron-right" size={16} /></span>
                </button>
              {/each}
            </div>
          </div>
        {/each}
        <p class="build-stamp">Brief · v{APP_VERSION}</p>
      </nav>

      <div bind:this={detailScrollEl} class="settings-detail">
        {#key activeSection}
          <div class="detail-pane">
            <div class="detail-head">
              <h2 class="detail-title">{activeMeta.label}</h2>
              <p class="detail-sub">{activeMeta.subtitle}</p>
            </div>

        {#if activeSection === 'appearance'}
          <section class="settings-group">
            <div class="settings-list">
              <div class="settings-row">
                <label class="settings-item-label" for="pref-theme">Theme</label>
                <select
                  id="pref-theme"
                  class="settings-select"
                  value={appStore.theme}
                  onchange={(e) =>
                    appStore.setTheme((e.currentTarget as HTMLSelectElement).value as ThemeMode)}
                >
                  <option value="system">Auto</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                  <option value="sepia">Sepia</option>
                </select>
              </div>

              <div class="settings-row settings-row-stacked">
                <div class="range-head">
                  <label class="settings-item-label" for="app-zoom-slider">App Zoom</label>
                  <div class="zoom-stepper">
                    <button
                      type="button"
                      class="zoom-step-btn"
                      aria-label="Decrease App Zoom by 1%"
                      disabled={appStore.appZoom <= 100}
                      onclick={() => appStore.setAppZoom(appStore.appZoom - 1)}
                    >
                      −
                    </button>
                    <span class="settings-value zoom-val" id="app-zoom-val">{appStore.appZoom}%</span>
                    <button
                      type="button"
                      class="zoom-step-btn"
                      aria-label="Increase App Zoom by 1%"
                      disabled={appStore.appZoom >= 160}
                      onclick={() => appStore.setAppZoom(appStore.appZoom + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
                <input
                  id="app-zoom-slider"
                  type="range"
                  min="100"
                  max="160"
                  step="1"
                  value={appStore.appZoom}
                  class="settings-range"
                  oninput={(e) =>
                    appStore.setAppZoom(Number((e.currentTarget as HTMLInputElement).value))}
                />
              </div>

              <div class="settings-row">
                <label class="settings-item-label" for="pref-font-family">Font</label>
                <select
                  id="pref-font-family"
                  class="settings-select"
                  value={appStore.fontFamily}
                  onchange={(e) =>
                    appStore.setFontFamily((e.currentTarget as HTMLSelectElement).value)}
                >
                  <option value="system">San Francisco</option>
                  <option value="inter">Inter</option>
                  <option value="serif">Georgia</option>
                  <option value="charter">Charter</option>
                  <option value="rounded">Rounded</option>
                </select>
              </div>

              <div class="settings-row">
                <label class="settings-item-label" for="pref-title-scale">Title Size</label>
                <select
                  id="pref-title-scale"
                  class="settings-select"
                  value={appStore.titleScale}
                  onchange={(e) =>
                    appStore.setTitleScale((e.currentTarget as HTMLSelectElement).value as TextScale)}
                >
                  <option value="default">Default</option>
                  <option value="comfortable">Large</option>
                </select>
              </div>

              <div class="settings-row">
                <label class="settings-item-label" for="pref-text-scale">Text Size</label>
                <select
                  id="pref-text-scale"
                  class="settings-select"
                  value={appStore.textScale}
                  onchange={(e) =>
                    appStore.setTextScale((e.currentTarget as HTMLSelectElement).value as TextScale)}
                >
                  <option value="default">Default</option>
                  <option value="comfortable">Large</option>
                </select>
              </div>

              <div class="settings-row">
                <label class="settings-item-label" for="pref-line-spacing">Line Spacing</label>
                <select
                  id="pref-line-spacing"
                  class="settings-select"
                  value={appStore.lineSpacing}
                  onchange={(e) =>
                    appStore.setLineSpacing(
                      (e.currentTarget as HTMLSelectElement).value as LineSpacing,
                    )}
                >
                  <option value="default">Default</option>
                  <option value="relaxed">Relaxed</option>
                </select>
              </div>

              <div class="settings-row desktop-only-row">
                <label class="settings-item-label" for="pref-reading-width">Reading Width</label>
                <select
                  id="pref-reading-width"
                  class="settings-select"
                  value={appStore.readingWidth}
                  onchange={(e) =>
                    appStore.setReadingWidth(
                      (e.currentTarget as HTMLSelectElement).value as ReadingWidth,
                    )}
                >
                  <option value="narrow">Narrow</option>
                  <option value="standard">Standard</option>
                  <option value="wide">Wide</option>
                </select>
              </div>

              <div class="settings-row">
                <span class="settings-item-label">Show source icons</span>
                <button
                  type="button"
                  class="toggle-switch"
                  data-on={appStore.showSourceIcons ? 'true' : 'false'}
                  role="switch"
                  aria-checked={appStore.showSourceIcons}
                  aria-label="Show source icons"
                  onclick={() => appStore.setShowSourceIcons(!appStore.showSourceIcons)}
                ></button>
              </div>
            </div>
          </section>
        {:else if activeSection === 'reading'}
          <section class="settings-group">
            <div class="settings-list">
              <div class="settings-row">
                <div class="settings-row-copy">
                  <span class="settings-item-label">Top Stories</span>
                  <p class="settings-hint">Highlight top 5 stories based on what you read</p>
                </div>
                <button
                  type="button"
                  class="toggle-switch"
                  data-on={appStore.showTopStories ? 'true' : 'false'}
                  role="switch"
                  aria-checked={appStore.showTopStories}
                  aria-label="Top Stories"
                  onclick={() => appStore.setShowTopStories(!appStore.showTopStories)}
                ></button>
              </div>

              <div class="settings-row">
                <label class="settings-item-label" for="pref-pictures">Pictures</label>
                <select
                  id="pref-pictures"
                  class="settings-select"
                  value={appStore.pictureMode}
                  onchange={(e) =>
                    appStore.setPictureMode(
                      (e.currentTarget as HTMLSelectElement).value as PictureMode,
                    )}
                >
                  <option value="off">Off</option>
                  <option value="small">Small</option>
                  <option value="large">Large</option>
                </select>
              </div>

              <div class="settings-row">
                <div class="settings-row-copy">
                  <span class="settings-item-label">Merge heading with text</span>
                  <p class="settings-hint">Flow headline inline with preview text</p>
                </div>
                <button
                  type="button"
                  class="toggle-switch"
                  data-on={appStore.mergeTitlePreview ? 'true' : 'false'}
                  role="switch"
                  aria-checked={appStore.mergeTitlePreview}
                  aria-label="Merge heading with text"
                  onclick={() => appStore.setMergeTitlePreview(!appStore.mergeTitlePreview)}
                ></button>
              </div>

              <div class="settings-row settings-row-stacked">
                <div class="range-head">
                  <label class="settings-item-label" for="feed-lines-slider">Feed preview lines</label>
                  <span class="settings-value" id="feed-lines-val">
                    {appStore.excerptLines === 0
                      ? 'Off'
                      : appStore.excerptLines === 1
                        ? '1 line'
                        : `${appStore.excerptLines} lines`}
                  </span>
                </div>
                <input
                  id="feed-lines-slider"
                  type="range"
                  min="0"
                  max="10"
                  step="1"
                  value={appStore.excerptLines}
                  class="settings-range"
                  oninput={(e) =>
                    appStore.setExcerptLines(Number((e.currentTarget as HTMLInputElement).value))}
                />
              </div>

              <div class="settings-row settings-row-stacked">
                <div class="range-head">
                  <label class="settings-item-label" for="social-lines-slider">Social preview lines</label>
                  <span class="settings-value" id="social-lines-val">
                    {appStore.socialExcerptLines === 0
                      ? 'Off'
                      : appStore.socialExcerptLines === 1
                        ? '1 line'
                        : `${appStore.socialExcerptLines} lines`}
                  </span>
                </div>
                <input
                  id="social-lines-slider"
                  type="range"
                  min="0"
                  max="15"
                  step="1"
                  value={appStore.socialExcerptLines}
                  class="settings-range"
                  oninput={(e) =>
                    appStore.setSocialExcerptLines(
                      Number((e.currentTarget as HTMLInputElement).value),
                    )}
                />
              </div>

              <div class="settings-row">
                <label class="settings-item-label" for="pref-sort-order">Sort order</label>
                <select
                  id="pref-sort-order"
                  class="settings-select"
                  value={appStore.sortOrder}
                  onchange={(e) =>
                    appStore.setSortOrder(
                      (e.currentTarget as HTMLSelectElement).value === 'asc' ? 'asc' : 'desc',
                    )}
                >
                  <option value="desc">Newest first</option>
                  <option value="asc">Oldest first</option>
                </select>
              </div>

              <div class="settings-row">
                <div class="settings-row-copy">
                  <span class="settings-item-label">Deduplicate by title</span>
                  <p class="settings-hint">Hide duplicate coverage of the same headline</p>
                </div>
                <button
                  type="button"
                  class="toggle-switch"
                  data-on={appStore.dedupTitles ? 'true' : 'false'}
                  role="switch"
                  aria-checked={appStore.dedupTitles}
                  aria-label="Deduplicate by title"
                  onclick={() => appStore.setDedupTitles(!appStore.dedupTitles)}
                ></button>
              </div>

              <div class="settings-row">
                <div class="settings-row-copy">
                  <span class="settings-item-label">Hide social reposts</span>
                  <p class="settings-hint">Keep Today focused on original posts</p>
                </div>
                <button
                  type="button"
                  class="toggle-switch"
                  data-on={appStore.hideSocialReposts ? 'true' : 'false'}
                  role="switch"
                  aria-checked={appStore.hideSocialReposts}
                  aria-label="Hide social reposts"
                  onclick={() => appStore.setHideSocialReposts(!appStore.hideSocialReposts)}
                ></button>
              </div>

              <div class="settings-row settings-row-stacked">
                <div class="settings-row-copy">
                  <label class="settings-item-label" for="mute-word-input">Muted words</label>
                  <p class="settings-hint">Hidden from Today and lists; Search and Saved still show them</p>
                </div>
                <form
                  class="mute-row"
                  onsubmit={(e) => {
                    e.preventDefault();
                    submitMuteWord();
                  }}
                >
                  <input
                    id="mute-word-input"
                    type="text"
                    size={1}
                    class="mute-input"
                    placeholder="Add a word or phrase"
                    autocomplete="off"
                    bind:value={muteInput}
                  />
                  <button type="submit" class="pill-btn pill-primary">Add</button>
                </form>
                {#if appStore.muteWords.length > 0}
                  <div class="mute-chips">
                    {#each appStore.muteWords as word (word)}
                      <button
                        type="button"
                        class="mute-chip"
                        aria-label={`Remove muted word ${word}`}
                        onclick={() => appStore.removeMuteWord(word)}
                      >
                        <span>{word}</span>
                        <Icon name="x" size={12} />
                      </button>
                    {/each}
                  </div>
                {/if}
              </div>
            </div>
          </section>
        {:else if activeSection === 'audio'}
          <section class="settings-group">
            <div class="settings-list">
              <div class="settings-row">
                <label class="settings-item-label" for="pref-voice-name">Voice</label>
                <select
                  id="pref-voice-name"
                  class="settings-select"
                  value={appStore.voiceName}
                  onchange={(e) =>
                    appStore.setVoiceName((e.currentTarget as HTMLSelectElement).value)}
                >
                  <optgroup label="Chirp 3 HD">
                    <option value="en-US-Chirp3-HD-Charon">Charon (HD)</option>
                    <option value="en-US-Chirp3-HD-Aoede">Aoede (HD)</option>
                    <option value="en-US-Chirp3-HD-Fenrir">Fenrir (HD)</option>
                    <option value="en-US-Chirp3-HD-Kore">Kore (HD)</option>
                    <option value="en-US-Chirp3-HD-Puck">Puck (HD)</option>
                  </optgroup>
                  <optgroup label="WaveNet">
                    <option value="en-US-Wavenet-D">WaveNet D</option>
                    <option value="en-US-Wavenet-F">WaveNet F</option>
                    <option value="en-US-Wavenet-J">WaveNet J</option>
                  </optgroup>
                </select>
              </div>

              <div class="settings-row">
                <label class="settings-item-label" for="pref-default-speed">Playback speed</label>
                <select
                  id="pref-default-speed"
                  class="settings-select"
                  value={String(appStore.defaultPlaybackRate)}
                  onchange={(e) =>
                    appStore.setDefaultPlaybackRate(
                      Number((e.currentTarget as HTMLSelectElement).value),
                    )}
                >
                  <option value="1">1×</option>
                  <option value="1.25">1.25×</option>
                  <option value="1.5">1.5×</option>
                  <option value="1.75">1.75×</option>
                  <option value="2">2×</option>
                </select>
              </div>

              <div class="settings-row">
                <div class="settings-row-copy">
                  <span class="settings-item-label">Auto-mark read when finished</span>
                  <p class="settings-hint">Mark Listen Later articles read on completion</p>
                </div>
                <button
                  type="button"
                  class="toggle-switch"
                  data-on={appStore.voiceAutoMarkRead ? 'true' : 'false'}
                  role="switch"
                  aria-checked={appStore.voiceAutoMarkRead}
                  aria-label="Auto-mark read when finished"
                  onclick={() => appStore.setVoiceAutoMarkRead(!appStore.voiceAutoMarkRead)}
                ></button>
              </div>

              <div class="settings-row">
                <div class="settings-row-copy">
                  <span class="settings-item-label">Show played episodes</span>
                  <p class="settings-hint">Keep finished items visible in Listen Later and Podcasts</p>
                </div>
                <button
                  type="button"
                  class="toggle-switch"
                  data-on={appStore.showPlayedAudio ? 'true' : 'false'}
                  role="switch"
                  aria-checked={appStore.showPlayedAudio}
                  aria-label="Show played episodes"
                  onclick={() => appStore.setShowPlayedAudio(!appStore.showPlayedAudio)}
                ></button>
              </div>

              {#if appStore.mode === 'cloud'}
                <div class="settings-row settings-row-stacked">
                  <div class="settings-row-copy">
                    <span class="settings-item-label">Private Podcast RSS</span>
                    <p class="settings-hint">
                      Subscribe in Apple Podcasts or Overcast to sync Listen Later
                    </p>
                  </div>
                  <div class="voice-feed-url" aria-live="polite">
                    {#if appStore.voiceFeedLoading}
                      Loading…
                    {:else if appStore.voiceFeedError}
                      {appStore.voiceFeedError}
                    {:else if appStore.voiceFeedUrl}
                      {appStore.voiceFeedUrl}
                    {:else}
                      Unavailable
                    {/if}
                  </div>
                  <div class="account-btn-group">
                    <button
                      type="button"
                      class="pill-btn"
                      disabled={!appStore.voiceFeedUrl || appStore.voiceFeedLoading}
                      onclick={() => void copyVoiceFeedUrl()}
                    >
                      {feedCopied ? 'Copied' : 'Copy link'}
                    </button>
                    <button
                      type="button"
                      class="pill-btn"
                      disabled={!appStore.user || appStore.voiceFeedLoading}
                      onclick={confirmRotateVoiceFeed}
                    >
                      Rotate token
                    </button>
                  </div>
                </div>
              {/if}
            </div>
          </section>
        {:else if activeSection === 'feeds'}
          <div class="fm-actions">
            <button
              type="button"
              class="pill-btn pill-primary"
              onclick={() => {
                dialogEl?.close();
                appStore.openAddFeed();
              }}
            >
              <Icon name="plus" size={15} />
              <span>Add feed</span>
            </button>
            <div class="fm-opml-actions">
              <button
                type="button"
                class="pill-btn"
                onclick={handleExportOpml}
                disabled={appStore.feeds.length === 0}
              >
                Export
              </button>
              <button type="button" class="pill-btn" onclick={() => fileInputEl?.click()}>
                Import
              </button>
              <input
                bind:this={fileInputEl}
                type="file"
                accept=".opml,.xml,text/xml,application/xml"
                class="sr-only-input"
                onchange={handleImportOpml}
              />
            </div>
          </div>

          {#if feedsByFolder.length === 0}
            <p class="fm-empty">No feeds yet. Tap Add feed to get started.</p>
          {:else}
            {#each feedsByFolder as group, idx (group.folder)}
              <div class="fm-folder">
                <div class="fm-folder-head">
                  <span class="fm-folder-name">{group.folder}</span>
                  <div class="fm-folder-right">
                    <span class="fm-folder-count">{group.feeds.length}</span>
                    {#if feedsByFolder.length > 1}
                      <button
                        type="button"
                        class="order-move-btn"
                        aria-label={`Move ${group.folder} up`}
                        title="Move up"
                        disabled={idx === 0}
                        onclick={() => appStore.moveCategoryOrder(group.folder, -1)}
                      >
                        <Icon name="chevron-up" size={14} />
                      </button>
                      <button
                        type="button"
                        class="order-move-btn"
                        aria-label={`Move ${group.folder} down`}
                        title="Move down"
                        disabled={idx === feedsByFolder.length - 1}
                        onclick={() => appStore.moveCategoryOrder(group.folder, 1)}
                      >
                        <Icon name="chevron-down" size={14} />
                      </button>
                    {/if}
                  </div>
                </div>
                <div class="settings-list">
                {#each group.feeds as feed (feed.url)}
                  <div class="feed-row">
                    <div class="feed-row-copy">
                      <span class="feed-row-name">{feed.name}</span>
                      <span class="feed-row-cat">{feed.url}</span>
                    </div>
                    <div class="feed-row-actions">
                      {#if appStore.supportsPreExtract(feed.url)}
                        <button
                          type="button"
                          class={[
                            'feed-row-action',
                            'prefetch',
                            feed.preExtract !== false ? 'is-on' : 'is-off',
                          ]}
                          aria-pressed={feed.preExtract !== false}
                          aria-label={`Pre-fetch full text for ${feed.name}`}
                          title={feed.preExtract !== false
                            ? 'Pre-fetch full text: ON (0 ms open)'
                            : 'Pre-fetch full text: OFF — click to enable'}
                          onclick={() => void appStore.toggleFeedPreExtract(feed)}
                        >
                          <Icon name="zap" size={16} filled={feed.preExtract !== false} />
                        </button>
                      {/if}
                      <button
                        type="button"
                        class="feed-row-action edit"
                        aria-label={`Edit ${feed.name}`}
                        title="Edit feed"
                        onclick={() => {
                          dialogEl?.close();
                          appStore.openEditFeed(feed);
                        }}
                      >
                        <Icon name="edit" size={16} />
                      </button>
                      <button
                        type="button"
                        class="feed-row-action remove"
                        aria-label={`Remove ${feed.name}`}
                        title="Remove feed"
                        onclick={() => confirmDeleteFeed(feed)}
                      >
                        <Icon name="trash" size={16} />
                      </button>
                    </div>
                  </div>
                {/each}
                </div>
              </div>
            {/each}
          {/if}
        {:else if activeSection === 'podcasts'}
          <div class="fm-actions">
            <button
              type="button"
              class="pill-btn pill-primary"
              onclick={() => {
                dialogEl?.close();
                appStore.openAddPodcast();
              }}
            >
              <Icon name="plus" size={15} />
              <span>Add podcast</span>
            </button>
            <span class="fm-folder-count">{appStore.podcastShows.length} subscribed</span>
          </div>

          {#if sortedPodcasts.length === 0}
            <p class="fm-empty">No subscribed podcasts yet. Tap Add podcast to subscribe.</p>
          {:else}
            <div class="settings-list">
              {#each sortedPodcasts as show (show.id)}
                <div class="feed-row">
                  <button
                    type="button"
                    class="feed-row-open"
                    onclick={() => openPodcastShow(show.id)}
                  >
                    <span class="feed-row-name">{show.title}</span>
                    <span class="feed-row-cat">{show.author || show.feedUrl}</span>
                  </button>
                  <div class="feed-row-actions">
                    <select
                      class="feed-intro-select"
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
                      class="feed-row-action remove"
                      aria-label={`Unsubscribe from ${show.title}`}
                      title="Unsubscribe"
                      onclick={() => confirmUnsubscribePodcast(show)}
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        {:else if activeSection === 'account'}
          <section class="settings-group">
            <h3 class="settings-section-label">Refresh</h3>
            <div class="settings-list">
              <div class="settings-row">
                <label class="settings-item-label" for="pref-auto-refresh">Auto-Refresh</label>
                <select
                  id="pref-auto-refresh"
                  class="settings-select"
                  value={String(appStore.autoRefresh)}
                  onchange={(e) =>
                    appStore.setAutoRefresh(Number((e.currentTarget as HTMLSelectElement).value))}
                >
                  <option value="0">Off</option>
                  <option value="15">15 minutes</option>
                  <option value="30">30 minutes</option>
                  <option value="60">1 hour</option>
                </select>
              </div>
            </div>
          </section>

          <section class="settings-group">
            <h3 class="settings-section-label">Account</h3>
            <div class="settings-list">
              <div class="settings-row settings-row-stacked">
                <div class="settings-row-copy">
                  <span class="settings-item-label account-email">{appStore.user?.email || 'Not signed in'}</span>
                  <p class="settings-hint">
                    {appStore.feeds.length} feeds · {appStore.podcastShows.length} podcasts ·
                    {appStore.savedRaw.length} saved
                  </p>
                  <p class="sync-health" role="status" aria-live="polite">
                    <span
                      class={[
                        'sync-dot',
                        appStore.syncStatus === 'error'
                          ? 'is-error'
                          : appStore.syncStatus === 'syncing'
                            ? 'is-syncing'
                            : appStore.syncStatus === 'synced'
                              ? 'is-synced'
                              : '',
                      ]}
                      aria-hidden="true"
                    ></span>
                    <span>
                      {#if !appStore.user || appStore.mode !== 'cloud'}
                        Local only
                      {:else if appStore.syncStatus === 'syncing'}
                        Syncing…
                      {:else if appStore.syncStatus === 'error'}
                        Sync issue — tap Sync to retry
                      {:else if appStore.lastSyncedAt}
                        Synced · {formatRelativeTime(appStore.lastSyncedAt)} ago
                      {:else}
                        Ready to sync
                      {/if}
                    </span>
                  </p>
                </div>
                <div class="account-btn-group">
                  <button
                    type="button"
                    class="pill-btn"
                    onclick={() => appStore.refresh()}
                    disabled={appStore.syncStatus === 'syncing' || !appStore.user}
                  >
                    {appStore.syncStatus === 'syncing' ? 'Syncing…' : 'Sync'}
                  </button>
                  {#if appStore.user && appStore.mode === 'cloud'}
                    <button
                      type="button"
                      class="pill-btn is-danger"
                      onclick={() => appStore.signOut()}
                    >
                      Sign Out
                    </button>
                  {/if}
                </div>
              </div>
              <div class="settings-row">
                <div class="settings-row-copy">
                  <span class="settings-item-label">Display defaults</span>
                  <p class="settings-hint">Reset theme, zoom, font, and card layout</p>
                </div>
                <button
                  type="button"
                  class="pill-btn"
                  onclick={() => appStore.resetDisplayDefaults()}
                >
                  Reset
                </button>
              </div>
            </div>
          </section>
        {/if}
          </div>
        {/key}
      </div>
    </div>
  </div>
</dialog>

<style>
  .settings-dialog {
    width: min(calc(100vw - 32px), 840px);
    height: min(84vh, 660px);
    max-height: 90vh;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 16px;
    background-color: var(--bg-canvas);
    color: var(--text-1);
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
    overflow: hidden;
  }

  .settings-dialog::backdrop {
    background-color: rgba(0, 0, 0, 0.62);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
  }

  @media (prefers-reduced-motion: no-preference) {
    .settings-dialog[open] {
      transition: opacity 160ms cubic-bezier(0.2, 0.8, 0.2, 1),
        transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    @starting-style {
      .settings-dialog[open] {
        opacity: 0;
        transform: translateY(6px) scale(0.985);
      }
    }
  }

  .settings-shell {
    container-type: inline-size;
    container-name: settings-shell;
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .settings-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 14px 16px 14px 20px;
    border-block-end: 1px solid var(--hairline);
    background-color: var(--bg-elevated);
    flex-shrink: 0;
  }

  .settings-head-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .settings-back-btn {
    display: none;
    align-items: center;
    gap: 2px;
    min-height: 34px;
    padding: 0 10px 0 4px;
    border-radius: var(--radius-pill);
    color: var(--accent);
    font-size: calc(15px * var(--app-zoom, 1));
    font-weight: 500;
    flex-shrink: 0;
  }

  .settings-back-btn:hover {
    background-color: var(--bg-subtle);
  }

  .settings-title {
    font-size: calc(20px * var(--app-zoom, 1));
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .settings-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    border-radius: 9999px;
    color: var(--text-3);
    flex-shrink: 0;
  }

  .settings-close:hover {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .settings-body {
    display: flex;
    flex: 1 1 0;
    min-height: 0;
    overflow: hidden;
  }

  .settings-nav {
    width: 228px;
    flex-shrink: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior-y: contain;
    padding: 14px 10px 10px;
    border-inline-end: 1px solid var(--hairline);
    background-color: var(--bg-elevated);
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .nav-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .nav-group-label {
    font-size: calc(12px * var(--app-zoom, 1));
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-3);
    padding: 0 12px 2px;
  }

  .nav-group-items {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .nav-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 38px;
    padding: 6px 12px;
    border-radius: var(--radius-pill);
    color: var(--text-2);
    font-size: calc(15px * var(--app-zoom, 1));
    font-weight: 500;
    text-align: start;
    transition: background-color 140ms ease, color 140ms ease;
  }

  .nav-item:hover {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .nav-item[data-active='true'] {
    background-color: var(--accent-soft);
    color: var(--accent);
    font-weight: 600;
  }

  .nav-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .nav-label {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .nav-count {
    font-size: calc(13px * var(--app-zoom, 1));
    font-variant-numeric: tabular-nums;
    color: var(--text-3);
    flex-shrink: 0;
  }

  .nav-item[data-active='true'] .nav-count {
    color: var(--accent);
  }

  .nav-chevron {
    display: none;
    align-items: center;
    justify-content: center;
    color: var(--text-3);
    flex-shrink: 0;
  }

  .settings-detail {
    flex: 1 1 0;
    min-width: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior-y: contain;
    padding: 20px 24px 28px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .detail-pane {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }

  @media (prefers-reduced-motion: no-preference) {
    .detail-pane {
      animation: settings-pane-in 120ms ease-out;
    }

    @keyframes settings-pane-in {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }
  }

  .detail-head {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-inline: 2px;
  }

  .detail-title {
    font-size: calc(20px * var(--app-zoom, 1));
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--text-1);
  }

  .detail-sub {
    font-size: calc(13.5px * var(--app-zoom, 1));
    color: var(--text-3);
    line-height: 1.35;
  }

  .build-stamp {
    margin-block-start: auto;
    padding: 10px 12px 2px;
    font-size: 11px;
    color: var(--text-3);
    text-align: center;
  }

  /* Single-pane drill-down on narrow desktop dialogs and phones. */
  @container settings-shell (max-width: 679px) {
    .settings-shell[data-mobile-level='root'] .settings-nav {
      width: 100%;
      border-inline-end: none;
      background-color: transparent;
      padding: 14px;
    }

    .settings-shell[data-mobile-level='root'] .settings-detail {
      display: none;
    }

    .settings-shell[data-mobile-level='root'] .nav-group-label {
      padding: 0 6px 2px;
    }

    .settings-shell[data-mobile-level='root'] .nav-group-items {
      gap: 6px;
    }

    .settings-shell[data-mobile-level='root'] .nav-item {
      min-height: 46px;
      padding: 10px 14px;
      font-size: calc(16px * var(--app-zoom, 1));
      color: var(--text-1);
      background-color: rgba(120, 120, 128, 0.1);
    }

    .settings-shell[data-mobile-level='root'] .nav-item[data-active='true'] {
      color: var(--text-1);
      font-weight: 500;
      background-color: rgba(120, 120, 128, 0.1);
    }

    :global(:root.dark) .settings-shell[data-mobile-level='root'] .nav-item {
      background-color: rgba(255, 255, 255, 0.055);
    }

    :global(:root.sepia) .settings-shell[data-mobile-level='root'] .nav-item {
      background-color: rgba(44, 36, 27, 0.06);
    }

    @media (prefers-color-scheme: dark) {
      :global(:root:not(.light):not(.sepia)) .settings-shell[data-mobile-level='root'] .nav-item {
        background-color: rgba(255, 255, 255, 0.055);
      }
    }

    .settings-shell[data-mobile-level='root'] .nav-chevron {
      display: inline-flex;
    }

    .settings-shell[data-mobile-level='detail'] .settings-nav {
      display: none;
    }

    .settings-shell[data-mobile-level='detail'] .settings-detail {
      width: 100%;
      padding: 14px 14px 28px;
    }

    .settings-shell[data-mobile-level='detail'] .settings-back-btn {
      display: inline-flex;
    }

    .settings-shell[data-mobile-level='detail'] .title-root {
      display: none;
    }
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .settings-dialog {
      width: 100%;
      max-width: 100%;
      height: 100vh;
      height: 100dvh;
      max-height: 100dvh;
      margin: 0;
      border: none;
      border-radius: 0;
    }

    .settings-shell {
      height: 100%;
      max-height: 100%;
      padding-block-start: env(safe-area-inset-top, 0px);
      padding-block-end: env(safe-area-inset-bottom, 0px);
    }

    .settings-head {
      padding: 12px 14px;
    }

    .settings-shell[data-mobile-level='root'] .settings-nav {
      width: 100%;
      border-inline-end: none;
      background-color: transparent;
      padding: 14px;
    }

    .settings-shell[data-mobile-level='root'] .settings-detail {
      display: none;
    }

    .settings-shell[data-mobile-level='root'] .nav-group-label {
      padding: 0 6px 2px;
    }

    .settings-shell[data-mobile-level='root'] .nav-group-items {
      gap: 6px;
    }

    .settings-shell[data-mobile-level='root'] .nav-item {
      min-height: 46px;
      padding: 10px 14px;
      font-size: calc(16px * var(--app-zoom, 1));
      color: var(--text-1);
      background-color: rgba(120, 120, 128, 0.1);
    }

    .settings-shell[data-mobile-level='root'] .nav-item[data-active='true'] {
      color: var(--text-1);
      font-weight: 500;
      background-color: rgba(120, 120, 128, 0.1);
    }

    :global(:root.dark) .settings-shell[data-mobile-level='root'] .nav-item {
      background-color: rgba(255, 255, 255, 0.055);
    }

    :global(:root.sepia) .settings-shell[data-mobile-level='root'] .nav-item {
      background-color: rgba(44, 36, 27, 0.06);
    }

    @media (prefers-color-scheme: dark) {
      :global(:root:not(.light):not(.sepia)) .settings-shell[data-mobile-level='root'] .nav-item {
        background-color: rgba(255, 255, 255, 0.055);
      }
    }

    .settings-shell[data-mobile-level='root'] .nav-chevron {
      display: inline-flex;
    }

    .settings-shell[data-mobile-level='detail'] .settings-nav {
      display: none;
    }

    .settings-shell[data-mobile-level='detail'] .settings-detail {
      width: 100%;
      padding: 14px 14px 28px;
    }

    .settings-shell[data-mobile-level='detail'] .settings-back-btn {
      display: inline-flex;
    }

    .settings-shell[data-mobile-level='detail'] .title-root {
      display: none;
    }
  }

  @media (max-resolution: 1.25dppx) {
    .settings-title,
    .detail-title {
      font-size: round(nearest, calc(20px * var(--app-zoom, 1)), 1px);
    }
  }

  .settings-group {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .settings-section-label {
    font-size: calc(13px * var(--app-zoom, 1));
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-3);
    margin-block-end: 8px;
    padding-inline: 4px;
  }

  /* iOS grouped list */
  .settings-list {
    width: 100%;
    min-width: 0;
    background-color: rgba(120, 120, 128, 0.1);
    border-radius: 12px;
    overflow: hidden;
  }

  :global(:root.dark) .settings-list {
    background-color: rgba(255, 255, 255, 0.055);
  }

  :global(:root.sepia) .settings-list {
    background-color: rgba(44, 36, 27, 0.055);
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not(.light):not(.sepia)) .settings-list {
      background-color: rgba(255, 255, 255, 0.055);
    }
  }

  .settings-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    column-gap: 12px;
    row-gap: 8px;
    width: 100%;
    min-width: 0;
    padding: 12px 14px;
    border-block-end: 1px solid rgba(148, 163, 184, 0.14);
    text-align: start;
  }

  .settings-row:has(> .settings-select) {
    flex-wrap: nowrap;
  }

  .settings-row:last-child {
    border-block-end: none;
  }

  .settings-row-stacked {
    flex-direction: column;
    flex-wrap: nowrap;
    align-items: stretch;
    gap: 10px;
    min-width: 0;
  }

  .range-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .zoom-stepper {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--ghost-border);
    border-radius: var(--radius-pill);
    background-color: var(--ghost-recessed-bg);
    box-shadow: var(--ghost-shadow);
  }

  .zoom-step-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border: none;
    border-radius: var(--radius-pill);
    background-color: transparent;
    color: var(--text-2);
    font-size: 16px;
    line-height: 1;
    cursor: pointer;
    transition: background-color 140ms ease, color 140ms ease, opacity 140ms ease;
  }

  .zoom-step-btn:hover:not(:disabled) {
    background-color: var(--ghost-hover-bg);
    color: var(--text-1);
  }

  .zoom-step-btn:disabled {
    opacity: 0.35;
    cursor: default;
  }

  .zoom-val {
    min-width: 3.4em;
    text-align: center;
    color: var(--text-1);
    font-size: calc(14px * var(--app-zoom, 1));
    font-weight: 500;
  }

  .settings-value {
    font-size: calc(16px * var(--app-zoom, 1));
    font-weight: 600;
    color: var(--accent);
    font-variant-numeric: tabular-nums;
  }

  .settings-range {
    width: 100%;
    cursor: pointer;
    accent-color: var(--accent);
  }

  .settings-row-copy {
    flex: 1 1 160px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .settings-row-stacked .settings-row-copy {
    flex: 0 0 auto;
    width: 100%;
  }

  .account-email {
    display: block;
    width: 100%;
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .sync-health {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-block-start: 4px;
    font-size: calc(13px * var(--app-zoom, 1));
    color: var(--text-3);
  }

  .sync-dot {
    width: 7px;
    height: 7px;
    border-radius: var(--radius-pill);
    background-color: var(--text-3);
    opacity: 0.6;
    flex-shrink: 0;
  }

  .sync-dot.is-synced {
    background-color: #22c55e;
    opacity: 1;
  }

  .sync-dot.is-syncing {
    background-color: var(--btn-primary-bg);
    opacity: 1;
  }

  .sync-dot.is-error {
    background-color: var(--danger);
    opacity: 1;
  }

  .settings-item-label {
    font-size: calc(16px * var(--app-zoom, 1));
    font-weight: 500;
    line-height: 1.3;
    color: var(--text-1);
    overflow-wrap: break-word;
  }

  .settings-hint {
    font-size: calc(13px * var(--app-zoom, 1));
    line-height: 1.35;
    color: var(--text-3);
  }

  /* Muted words */
  .mute-row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    max-width: 100%;
    min-width: 0;
  }

  .mute-input {
    flex: 1 1 0;
    width: 0;
    min-width: 0;
    max-width: 100%;
    min-height: 36px;
    padding: 6px 12px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background-color: var(--bg-canvas);
    color: var(--text-1);
    font-size: calc(16px * var(--app-zoom, 1));
  }

  .mute-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    width: 100%;
    min-width: 0;
  }

  .mute-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    max-width: 100%;
    padding: 5px 10px;
    border-radius: 999px;
    background-color: var(--ghost-active-bg);
    border: 1px solid var(--ghost-active-border);
    color: var(--text-1);
    font-size: calc(13.5px * var(--app-zoom, 1));
  }

  .mute-chip span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .fm-folder-right {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .order-move-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--ghost-border);
    background-color: var(--ghost-bg);
    box-shadow: var(--ghost-shadow);
    color: var(--text-2);
    cursor: pointer;
    transition: background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease, color 140ms ease, opacity 140ms ease;
  }

  .order-move-btn:hover:not(:disabled) {
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
    box-shadow: var(--ghost-hover-shadow);
    color: var(--text-1);
  }

  .order-move-btn:disabled {
    opacity: 0.28;
    cursor: default;
  }

  /* iOS green toggle switch */
  .toggle-switch {
    position: relative;
    flex-shrink: 0;
    margin-inline-start: auto;
    width: 41px;
    height: 25px;
    border-radius: var(--radius-pill);
    background-color: rgba(120, 120, 128, 0.34);
    transition: background-color 0.2s ease;
    cursor: pointer;
    border: none;
    padding: 0;
  }

  .toggle-switch::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 21px;
    height: 21px;
    border-radius: 50%;
    background-color: #ffffff;
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.22);
    transition: transform 0.2s ease;
  }

  .toggle-switch[data-on='true'] {
    background-color: #34c759;
  }

  .toggle-switch[data-on='true']::after {
    transform: translateX(16px);
  }

  /* Custom-chevron inline selects; browsers with base-select or native iOS chevrons use tighter end padding. */
  .settings-select,
  .feed-intro-select {
    field-sizing: content;
    min-height: 30px;
    padding: 4px 10px 4px 12px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border);
    background-color: rgba(120, 120, 128, 0.14);
    color: var(--text-1);
    font-size: calc(15px * var(--app-zoom, 1));
    font-weight: 500;
    cursor: pointer;
    flex-shrink: 1;
    min-width: 0;
    max-width: 100%;
    margin-inline-start: auto;
  }

  @supports not (appearance: base-select) {
    .settings-select,
    .feed-intro-select {
      padding-inline-end: 24px;
      -webkit-appearance: none;
      appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20width%3D%2712%27%20height%3D%2712%27%20viewBox%3D%270%200%2024%2024%27%20fill%3D%27none%27%20stroke%3D%27%238b949e%27%20stroke-width%3D%272.5%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpolyline%20points%3D%276%209%2012%2015%2018%209%27%2F%3E%3C%2Fsvg%3E");
      background-repeat: no-repeat;
      background-position: right 7px center;
      background-size: 10px 10px;
    }
  }

  .feed-intro-select {
    max-width: 124px;
    font-size: calc(13.5px * var(--app-zoom, 1));
  }

  .account-btn-group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .pill-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding: 0 13px;
    border-radius: 999px;
    border: 1px solid var(--ghost-border);
    background-color: var(--ghost-bg);
    box-shadow: var(--ghost-shadow);
    color: var(--text-1);
    font-size: calc(15px * var(--app-zoom, 1));
    font-weight: 500;
    white-space: nowrap;
    flex-shrink: 0;
    transition: background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease, filter 140ms ease;
  }

  .pill-btn:hover:not(:disabled) {
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
    box-shadow: var(--ghost-hover-shadow);
  }

  .pill-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .pill-primary {
    background-color: var(--btn-primary-bg);
    border-color: transparent;
    box-shadow: none;
    color: #ffffff;
    font-weight: 600;
  }

  .pill-primary:hover:not(:disabled) {
    background-color: var(--btn-primary-hover-bg);
    border-color: transparent;
    filter: none;
  }

  .pill-primary:disabled {
    background-color: var(--btn-disabled-bg);
    color: var(--btn-disabled-fg);
    opacity: 1;
    cursor: default;
  }

  .pill-btn.is-danger {
    color: var(--danger);
    border-color: transparent;
    background-color: var(--danger-bg);
    box-shadow: none;
  }

  .fm-actions {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .fm-actions .pill-btn {
    padding: 0 11px;
    gap: 5px;
  }

  .fm-opml-actions {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: 6px;
  }

  .fm-folder {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .fm-folder-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 2px 4px 6px;
  }

  .fm-folder-name {
    font-size: calc(13px * var(--app-zoom, 1));
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-3);
  }

  .fm-folder-count {
    font-size: calc(13px * var(--app-zoom, 1));
    font-variant-numeric: tabular-nums;
    color: var(--text-3);
  }

  .fm-empty {
    padding: 28px 12px;
    text-align: center;
    font-size: calc(16px * var(--app-zoom, 1));
    color: var(--text-3);
  }

  .feed-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-width: 0;
    max-width: 100%;
    padding: 12px 14px;
    border-block-end: 1px solid rgba(148, 163, 184, 0.14);
  }

  @media (min-width: 901px), (hover: hover) and (pointer: fine) {
    .feed-row {
      transition: background-color 140ms ease;
    }

    .feed-row:hover {
      background-color: rgba(120, 120, 128, 0.06);
    }

    :global(:root.dark) .feed-row:hover {
      background-color: rgba(255, 255, 255, 0.03);
    }

    @media (prefers-color-scheme: dark) {
      :global(:root:not(.light):not(.sepia)) .feed-row:hover {
        background-color: rgba(255, 255, 255, 0.03);
      }
    }
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .desktop-only-row {
      display: none;
    }
  }

  .feed-row:last-child {
    border-block-end: none;
  }

  .feed-row-copy,
  .feed-row-open {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    text-align: start;
  }

  .feed-row-name {
    display: block;
    max-width: 100%;
    font-size: calc(16px * var(--app-zoom, 1));
    font-weight: 600;
    color: var(--text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition: color 140ms ease;
  }

  .feed-row-open:hover .feed-row-name {
    color: var(--accent);
  }

  .feed-row-cat {
    display: block;
    max-width: 100%;
    font-size: calc(13px * var(--app-zoom, 1));
    color: var(--text-3);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .feed-row-actions {
    display: flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
  }

  .feed-row-action {
    width: 34px;
    height: 34px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius-pill);
    color: var(--text-3);
  }

  .feed-row-action:hover {
    background-color: rgba(148, 163, 184, 0.14);
  }

  .feed-row-action.edit:hover {
    color: var(--accent);
  }

  .feed-row-action.prefetch.is-on {
    color: var(--accent);
    background-color: var(--accent-soft);
  }

  .feed-row-action.prefetch.is-off {
    color: var(--text-3);
    opacity: 0.55;
  }

  .feed-row-action.prefetch:hover {
    color: var(--accent);
    opacity: 1;
  }

  .feed-row-action.remove:hover {
    color: #ef4444;
    background-color: rgba(239, 68, 68, 0.12);
  }

  .voice-feed-url {
    width: 100%;
    min-width: 0;
    padding: 8px 12px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background-color: var(--bg-canvas);
    color: var(--text-2);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: calc(13px * var(--app-zoom, 1));
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sr-only-input {
    display: none;
  }
</style>
