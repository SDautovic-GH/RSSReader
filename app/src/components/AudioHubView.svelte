<script lang="ts">
  import Icon from './Icon.svelte';
  import { formatMergedHeading, formatRelativeTime, isSafeHttpUrl } from '../lib/sanitize';
  import { appStore } from '../state/app.svelte';
  import { audioStore, formatAudioTime, parseDurationSeconds } from '../state/audio.svelte';
  import type { PodcastEpisode, PodcastSortMode } from '../types';

  const filteredVoice = $derived(
    appStore.showPlayedAudio
      ? appStore.voiceQueueItems
      : appStore.voiceQueueItems.filter((v) => !v.played),
  );

  const filteredEpisodes = $derived(
    appStore.showPlayedAudio
      ? appStore.podcastEpisodes.slice(0, 80)
      : appStore.podcastEpisodes.filter((e) => !e.played),
  );

  const hasPlayedVoice = $derived(appStore.voiceQueueItems.some((v) => v.played));
  const hasPlayedPodcasts = $derived(appStore.podcastEpisodes.some((e) => e.played));

  let failedArt = $state<Record<string, boolean>>({});
  let retriedArt = new Set<string>();
  let pasteUrl = $state('');
  let pasteBusy = $state(false);
  let pasteError = $state('');
  let sortMenuEl = $state<HTMLElement | null>(null);

  const sortOptions: { value: PodcastSortMode; label: string }[] = [
    { value: 'newest', label: 'Most recent' },
    { value: 'oldest', label: 'Oldest first' },
    { value: 'by-show', label: 'By podcast' },
  ];

  function toggleSortMenu(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const menu = sortMenuEl;
    const btn = event.currentTarget as HTMLElement;
    if (!menu) return;
    if (menu.matches(':popover-open')) {
      menu.hidePopover();
      return;
    }
    const r = btn.getBoundingClientRect();
    const menuW = 176;
    const left = Math.max(12, Math.min(window.innerWidth - menuW - 12, r.right - menuW));
    const top = Math.min(window.innerHeight - 160, r.bottom + 6);
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.showPopover();
  }

  function pickSort(mode: PodcastSortMode): void {
    appStore.setPodcastSort(mode);
    sortMenuEl?.hidePopover();
  }

  async function submitPasteUrl(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (pasteBusy) return;
    pasteError = '';
    pasteBusy = true;
    try {
      const res = await appStore.addVoiceUrl(pasteUrl);
      if (!res.ok) {
        pasteError = res.error || 'Could not add URL.';
        return;
      }
      pasteUrl = '';
      appStore.voicePasteOpen = false;
    } finally {
      pasteBusy = false;
    }
  }

  function showTitleFor(podcastId: string): string {
    return appStore.podcastShows.find((s) => s.id === podcastId)?.title ?? 'Podcast';
  }

  function normalizeArtUrl(raw: string): string {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('//')) return `https:${trimmed}`;
    return isSafeHttpUrl(trimmed) ? trimmed : '';
  }

  function rawArtworkFor(ep: PodcastEpisode): string {
    const epUrl = normalizeArtUrl(ep.image);
    if (epUrl) return epUrl;
    const show = appStore.podcastShows.find((s) => s.id === ep.podcastId);
    return normalizeArtUrl(show?.artwork || '') || normalizeArtUrl(show?.image || '');
  }

  function displayArtworkFor(ep: PodcastEpisode): string {
    const raw = rawArtworkFor(ep);
    if (!raw) return '';
    const cached = appStore.podcastArtCache[raw];
    if (cached) return cached;
    if (failedArt[raw]) return '';
    return raw;
  }

  async function handleArtError(ep: PodcastEpisode): Promise<void> {
    const raw = rawArtworkFor(ep);
    if (!raw || retriedArt.has(raw)) {
      if (raw) failedArt = { ...failedArt, [raw]: true };
      return;
    }
    retriedArt.add(raw);
    const dataUrl = await appStore.resolvePodcastArt(raw);
    if (!dataUrl) {
      failedArt = { ...failedArt, [raw]: true };
    }
  }

  function progressKeyFor(ep: PodcastEpisode): string {
    return `pd:${ep.podcastId}:${ep.id}`;
  }

  function progressPctFor(ep: PodcastEpisode): number {
    const saved = audioStore.progressMap[progressKeyFor(ep)]?.pos || 0;
    const dur = parseDurationSeconds(ep.duration, ep.durationSec);
    if (dur <= 0 || saved <= 0) return 0;
    return Math.min(100, Math.round((saved / dur) * 100));
  }

  function durationLabelFor(ep: PodcastEpisode): string {
    const dur = parseDurationSeconds(ep.duration, ep.durationSec);
    if (dur <= 0) return '';
    const saved = audioStore.progressMap[progressKeyFor(ep)]?.pos || 0;
    if (saved > 10 && dur - saved >= 30) {
      return `${Math.max(1, Math.round((dur - saved) / 60))}m left`;
    }
    return formatAudioTime(dur);
  }

  function shouldShowGroupHeading(index: number): boolean {
    if (appStore.podcastSort !== 'by-show' || appStore.selectedPodcastId) return false;
    if (index === 0) return true;
    return filteredEpisodes[index].podcastId !== filteredEpisodes[index - 1].podcastId;
  }

  function handleShowFilterChange(event: Event): void {
    const val = (event.currentTarget as HTMLSelectElement).value;
    appStore.selectedPodcastId = val || null;
  }

  const mergedHeading = formatMergedHeading;

  function statusLabel(status: string, played: boolean): string {
    if (played) return 'Played';
    switch (status) {
      case 'ready':
        return 'Ready';
      case 'generating':
        return 'Generating…';
      case 'queued':
        return 'Queued';
      case 'error':
      case 'failed':
        return 'Error';
      case 'snippet':
        return 'Snippet';
      default:
        return status || 'Queued';
    }
  }
</script>

<div class="audio-hub">
  {#if appStore.activeView === 'listen-later'}
    <div class="toolbar desk-only">
      <div class="toolbar-actions">
        {#if hasPlayedVoice}
          <button
            type="button"
            class={['ctrl-icon-btn', appStore.showPlayedAudio && 'is-accent']}
            aria-pressed={appStore.showPlayedAudio}
            aria-label={appStore.showPlayedAudio ? 'Hide played' : 'Show played'}
            title={appStore.showPlayedAudio ? 'Hide played' : 'Show played'}
            onclick={() => appStore.setShowPlayedAudio(!appStore.showPlayedAudio)}
          >
            <Icon name={appStore.showPlayedAudio ? 'eye' : 'eye-off'} size={16} />
          </button>
        {/if}
        <button
          type="button"
          class={['pill-btn', appStore.voicePasteOpen && 'is-accent']}
          onclick={() => {
            appStore.voicePasteOpen = !appStore.voicePasteOpen;
            pasteError = '';
          }}
        >
          <Icon name={appStore.voicePasteOpen ? 'x' : 'plus'} size={14} />
          <span>{appStore.voicePasteOpen ? 'Cancel' : 'Add URL'}</span>
        </button>
      </div>
    </div>

    {#if appStore.voicePasteOpen}
      <form class="paste-url-form" onsubmit={submitPasteUrl}>
        <div class="paste-url-row">
          <input
            type="url"
            class="paste-url-input"
            placeholder="Paste article URL…"
            aria-label="Article URL"
            bind:value={pasteUrl}
            disabled={pasteBusy}
          />
          <button
            type="submit"
            class="pill-btn is-primary"
            disabled={pasteBusy || !pasteUrl.trim()}
          >
            {pasteBusy ? 'Adding…' : 'Add'}
          </button>
        </div>
        {#if pasteError}
          <p class="error-note">{pasteError}</p>
        {/if}
      </form>
    {/if}

    {#if filteredVoice.length === 0}
      <section class="empty-state">
        <h2 class="empty-title">Listen Later is clear</h2>
        <p class="empty-copy">
          Tap the headphones icon on any story card to queue it for audio playback.
        </p>
      </section>
    {:else}
      <div class="audio-list">
        {#each filteredVoice as item, idx (item.link)}
          <article class={['audio-card', item.played && 'is-played']}>
            <div class="card-top">
              <div class="meta-line">
                <span class="source-name">{item.source || 'Listen Later'}</span>
                <div class="meta-sub">
                  <span class={['status-pill', item.status === 'error' && 'is-error']}>
                    {statusLabel(item.status, item.played)}
                  </span>
                  {#if parseDurationSeconds(item.duration, item.durationSec) > 0}
                    <span class="dur-label">
                      {formatAudioTime(parseDurationSeconds(item.duration, item.durationSec))}
                    </span>
                  {/if}
                </div>
              </div>

              <div class="card-actions">
                {#if filteredVoice.length > 1}
                  <button
                    type="button"
                    class="icon-act"
                    aria-label="Move up"
                    title="Move up"
                    disabled={idx === 0}
                    onclick={() => void appStore.moveVoiceItem(item, -1)}
                  >
                    <Icon name="chevron-up" size={16} />
                  </button>
                  <button
                    type="button"
                    class="icon-act"
                    aria-label="Move down"
                    title="Move down"
                    disabled={idx === filteredVoice.length - 1}
                    onclick={() => void appStore.moveVoiceItem(item, 1)}
                  >
                    <Icon name="chevron-down" size={16} />
                  </button>
                {/if}
                {#if item.audioUrl}
                  <button
                    type="button"
                    class={['icon-act', audioStore.track?.key === `v:${item.id}` && audioStore.playing && 'is-accent']}
                    aria-label={
                      audioStore.track?.key === `v:${item.id}` && audioStore.playing
                        ? 'Pause'
                        : 'Play'
                    }
                    onclick={() => appStore.playVoiceItem(item)}
                  >
                    <Icon
                      name={
                        audioStore.track?.key === `v:${item.id}` && audioStore.playing
                          ? 'pause'
                          : 'play'
                      }
                      size={16}
                    />
                  </button>
                {/if}
                <button
                  type="button"
                  class={['icon-act', item.played && 'is-accent']}
                  aria-label={item.played ? 'Mark unplayed' : 'Mark played'}
                  title={item.played ? 'Mark unplayed' : 'Mark played'}
                  onclick={() => void appStore.markVoicePlayed(item, !item.played)}
                >
                  <Icon name="check" size={16} />
                </button>
                <button
                  type="button"
                  class="icon-act"
                  aria-label="Remove from Listen Later"
                  title="Remove"
                  onclick={() => void appStore.removeVoiceItem(item)}
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </div>

            {#if appStore.mergeTitlePreview && appStore.excerptLines > 0 && item.excerpt}
              <a
                href={isSafeHttpUrl(item.link) ? item.link : '#'}
                target="_blank"
                rel="noopener noreferrer"
                class="card-merged-copy"
              >
                <span class="merged-title">{mergedHeading(item.title)}</span>{' '}
                <span class="merged-excerpt">{item.excerpt}</span>
              </a>
            {:else}
              <a
                href={isSafeHttpUrl(item.link) ? item.link : '#'}
                target="_blank"
                rel="noopener noreferrer"
                class="card-title"
              >
                {item.title}
              </a>

              {#if item.excerpt && appStore.excerptLines > 0}
                <p class="card-excerpt">{item.excerpt}</p>
              {/if}
            {/if}

            {#if item.errorMsg}
              <p class="error-note">{item.errorMsg}</p>
            {/if}
          </article>
        {/each}
      </div>
    {/if}
  {:else}
    <div class="podcast-controls">
      <select
        class="select-pill podcast-show-select"
        aria-label="Filter by podcast"
        value={appStore.selectedPodcastId ?? ''}
        onchange={handleShowFilterChange}
      >
        <option value="">All Podcasts</option>
        {#each appStore.podcastShows as show (show.id)}
          <option value={show.id}>
            {show.title}{appStore.unplayedCountForShow(show.id) > 0
              ? ` (${appStore.unplayedCountForShow(show.id)})`
              : ''}
          </option>
        {/each}
      </select>

      <div class="subbar-actions">
        {#if appStore.selectedPodcastId}
          <select
            class="select-pill intro-skip-pill"
            aria-label="Intro skip"
            title="Auto-skip intro on new episodes"
            value={String(appStore.getPodcastIntroSkip(appStore.selectedPodcastId))}
            onchange={(e) => {
              if (appStore.selectedPodcastId) {
                appStore.setPodcastIntroSkip(
                  appStore.selectedPodcastId,
                  Number((e.currentTarget as HTMLSelectElement).value),
                );
              }
            }}
          >
            <option value="0">0s</option>
            <option value="15">15s</option>
            <option value="30">30s</option>
            <option value="60">60s</option>
          </select>
        {/if}

        <button
          type="button"
          class={['ctrl-icon-btn', appStore.podcastSort !== 'newest' && 'is-accent']}
          aria-label="Sort episodes"
          aria-haspopup="menu"
          title={`Sort: ${sortOptions.find((o) => o.value === appStore.podcastSort)?.label ?? 'Most recent'}`}
          onclick={toggleSortMenu}
        >
          <Icon name="arrow-up-down" size={15} />
        </button>

        {#if hasPlayedPodcasts}
          <button
            type="button"
            class={['ctrl-icon-btn', 'desk-only', appStore.showPlayedAudio && 'is-accent']}
            aria-pressed={appStore.showPlayedAudio}
            aria-label={appStore.showPlayedAudio ? 'Hide played' : 'Show played'}
            title={appStore.showPlayedAudio ? 'Hide played' : 'Show played'}
            onclick={() => appStore.setShowPlayedAudio(!appStore.showPlayedAudio)}
          >
            <Icon name={appStore.showPlayedAudio ? 'eye' : 'eye-off'} size={16} />
          </button>
        {/if}

        <button
          type="button"
          class="ctrl-icon-btn is-primary desk-only"
          aria-label="Add podcast"
          title="Add podcast"
          onclick={() => appStore.openAddPodcast()}
        >
          <Icon name="plus" size={16} />
        </button>

        <button
          type="button"
          class="ctrl-icon-btn desk-only"
          aria-label="Refresh podcasts"
          title="Refresh podcasts"
          onclick={() => void appStore.refreshPodcasts(true)}
        >
          <Icon name="refresh" size={15} />
        </button>
      </div>
    </div>

    <div bind:this={sortMenuEl} popover="auto" class="sort-menu" role="menu">
      {#each sortOptions as opt (opt.value)}
        <button
          type="button"
          class={['sort-menu-item', appStore.podcastSort === opt.value && 'is-active']}
          role="menuitemradio"
          aria-checked={appStore.podcastSort === opt.value}
          onclick={() => pickSort(opt.value)}
        >
          <span>{opt.label}</span>
          {#if appStore.podcastSort === opt.value}
            <Icon name="check" size={15} />
          {/if}
        </button>
      {/each}
    </div>

    {#if filteredEpisodes.length === 0}
      <section class="empty-state">
        <h2 class="empty-title">No unplayed episodes</h2>
        <p class="empty-copy">
          {appStore.podcastShows.length === 0
            ? 'Your subscribed podcasts will appear here once synced.'
            : 'All caught up on your current filter.'}
        </p>
      </section>
    {:else}
      <div class="audio-list">
        {#each filteredEpisodes as ep, idx (`${ep.podcastId}:${ep.id}`)}
          {#if shouldShowGroupHeading(idx)}
            <h3 class="show-group-heading">
              {ep.showTitle || ep.podcastTitle || showTitleFor(ep.podcastId)}
            </h3>
          {/if}

          <article class={['audio-card podcast-card', ep.played && 'is-played']}>
            <div class="podcast-head">
              {#if displayArtworkFor(ep)}
                <img
                  src={displayArtworkFor(ep)}
                  alt=""
                  class="episode-art"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  onerror={() => void handleArtError(ep)}
                />
              {:else}
                <div class="episode-art-fallback" aria-hidden="true">
                  <Icon name="podcast" size={26} />
                </div>
              {/if}

              <div class="episode-copy">
                {#if appStore.mergeTitlePreview && appStore.excerptLines > 0 && ep.excerpt}
                  <div class="card-merged-copy">
                    <span class="merged-title">{mergedHeading(ep.title)}</span>{' '}
                    <span class="merged-excerpt">{ep.excerpt}</span>
                  </div>
                {:else}
                  <h2 class="card-title">{ep.title}</h2>
                  {#if ep.excerpt && appStore.excerptLines > 0}
                    <p class="card-excerpt">
                      {ep.excerpt}
                    </p>
                  {/if}
                {/if}
              </div>
            </div>

            {#if progressPctFor(ep) > 0}
              <div class="progress-track" aria-hidden="true">
                <span class="progress-fill" style:width={`${progressPctFor(ep)}%`}></span>
              </div>
            {/if}

            <div class="podcast-bar">
              <div class="meta-line">
                {#if !appStore.selectedPodcastId}
                  <span class="source-name">
                    {ep.showTitle || ep.podcastTitle || showTitleFor(ep.podcastId)}
                  </span>
                {/if}
                {#if ep.publishedAt > 0 || durationLabelFor(ep)}
                  <div class="meta-sub">
                    {#if ep.publishedAt > 0}
                      <span class="dur-label">{formatRelativeTime(ep.publishedAt)}</span>
                    {/if}
                    {#if durationLabelFor(ep)}
                      <span class="dur-label">{durationLabelFor(ep)}</span>
                    {/if}
                  </div>
                {/if}
              </div>

              <div class="card-actions">
                {#if ep.audioUrl}
                  <button
                    type="button"
                    class={[
                      'icon-act',
                      'play-circle',
                      audioStore.track?.key === progressKeyFor(ep) &&
                        audioStore.playing &&
                        'is-playing',
                    ]}
                    aria-label={
                      audioStore.track?.key === progressKeyFor(ep) && audioStore.playing
                        ? 'Pause episode'
                        : 'Play episode'
                    }
                    onclick={() => appStore.playEpisode(ep)}
                  >
                    <Icon
                      name={
                        audioStore.track?.key === progressKeyFor(ep) && audioStore.playing
                          ? 'pause'
                          : 'play'
                      }
                      size={14}
                    />
                  </button>
                {/if}
                <button
                  type="button"
                  class={['icon-act', ep.played && 'is-accent']}
                  aria-label={ep.played ? 'Mark unplayed' : 'Mark played'}
                  title={ep.played ? 'Mark unplayed' : 'Mark played'}
                  onclick={() => void appStore.markEpisodePlayed(ep, !ep.played)}
                >
                  <Icon name="check" size={16} />
                </button>
              </div>
            </div>
          </article>
        {/each}
      </div>
    {/if}
  {/if}
</div>

<style>
  .audio-hub {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .podcast-controls {
    display: flex;
    align-items: center;
    flex-wrap: nowrap;
    gap: 8px;
    padding: 2px 14px 6px;
    min-width: 0;
  }

  .select-pill {
    field-sizing: content;
    min-height: 34px;
    height: 34px;
    padding: 0 10px 0 12px;
    border-radius: var(--radius-pill);
    background-color: var(--ghost-bg);
    border: 1px solid var(--ghost-border);
    box-shadow: var(--ghost-shadow);
    color: var(--text-1);
    font-size: calc(15px * var(--app-zoom, 1));
    font-weight: 500;
    cursor: pointer;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition: background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .select-pill:hover {
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
    box-shadow: var(--ghost-hover-shadow);
  }

  /* Custom single chevron on older browsers and on mobile touch browsers (where selects.css skips base-select) so Chrome never falls back to stacked native arrows. */
  @supports not (appearance: base-select) {
    .select-pill {
      padding-inline-end: 26px;
      -webkit-appearance: none;
      appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20width%3D%2712%27%20height%3D%2712%27%20viewBox%3D%270%200%2024%2024%27%20fill%3D%27none%27%20stroke%3D%27%238b949e%27%20stroke-width%3D%272.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpolyline%20points%3D%276%209%2012%2015%2018%209%27%2F%3E%3C%2Fsvg%3E");
      background-repeat: no-repeat;
      background-position: right 9px center;
      background-size: 11px 11px;
    }
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .select-pill {
      padding-inline-end: 26px;
      -webkit-appearance: none;
      appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20width%3D%2712%27%20height%3D%2712%27%20viewBox%3D%270%200%2024%2024%27%20fill%3D%27none%27%20stroke%3D%27%238b949e%27%20stroke-width%3D%272.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpolyline%20points%3D%276%209%2012%2015%2018%209%27%2F%3E%3C%2Fsvg%3E");
      background-repeat: no-repeat;
      background-position: right 9px center;
      background-size: 11px 11px;
    }
  }

  .podcast-show-select {
    flex: 1 1 0;
    min-width: 0;
    max-width: none;
  }

  @media (min-width: 901px), (hover: hover) and (pointer: fine) {
    .podcast-show-select {
      flex: 0 1 auto;
      max-width: 240px;
    }
  }

  .subbar-actions {
    margin-inline-start: auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .sort-menu {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 6px;
    width: 176px;
    border-radius: 14px;
    border: 1px solid rgba(0, 0, 0, 0.08);
    background-color: rgba(255, 255, 255, 0.92);
    color: #111827;
    box-shadow: 0 14px 40px rgba(0, 0, 0, 0.14), inset 0 0.5px 0 rgba(255, 255, 255, 0.95);
    -webkit-backdrop-filter: blur(24px) saturate(180%);
    backdrop-filter: blur(24px) saturate(180%);
    opacity: 0;
    transform: translateY(-4px) scale(0.97);
    transform-origin: top right;
    transition:
      display,
      overlay,
      opacity cubic-bezier(0.2, 0.8, 0.2, 1),
      transform cubic-bezier(0.2, 0.8, 0.2, 1);
    transition-duration: 160ms;
    transition-behavior: allow-discrete;
  }

  :global(:root.dark) .sort-menu {
    border: 1px solid rgba(255, 255, 255, 0.14);
    background-color: rgba(28, 28, 32, 0.92);
    color: #f5f5f7;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.62), inset 0 0.5px 0 rgba(255, 255, 255, 0.14);
  }

  :global(:root.sepia) .sort-menu {
    border: 1px solid rgba(44, 36, 27, 0.14);
    background-color: rgba(244, 239, 230, 0.96);
    color: #2c241b;
    box-shadow: 0 18px 48px rgba(44, 36, 27, 0.18), inset 0 0.5px 0 rgba(255, 250, 240, 0.7);
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not(.light):not(.sepia)) .sort-menu {
      border: 1px solid rgba(255, 255, 255, 0.14);
      background-color: rgba(28, 28, 32, 0.92);
      color: #f5f5f7;
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.62), inset 0 0.5px 0 rgba(255, 255, 255, 0.14);
    }
  }

  .sort-menu:popover-open {
    display: flex;
    flex-direction: column;
    gap: 2px;
    opacity: 1;
    transform: translateY(0) scale(1);
  }

  @starting-style {
    .sort-menu:popover-open {
      opacity: 0;
      transform: translateY(-4px) scale(0.97);
    }
  }

  .sort-menu-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 9px 12px;
    border-radius: 9px;
    border: none;
    background: transparent;
    color: inherit;
    font-size: calc(15px * var(--app-zoom, 1));
    font-weight: 450;
    text-align: start;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .sort-menu-item:hover,
  .sort-menu-item:focus-visible {
    background-color: var(--ghost-bg);
    outline: none;
  }

  .sort-menu-item.is-active {
    font-weight: 600;
    color: var(--accent);
  }

  .ctrl-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    border-radius: var(--radius-pill);
    background-color: var(--ghost-bg);
    border: 1px solid var(--ghost-border);
    box-shadow: var(--ghost-shadow);
    color: var(--text-2);
    flex-shrink: 0;
    transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
  }

  .ctrl-icon-btn:hover,
  .ctrl-icon-btn:active {
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
    box-shadow: var(--ghost-hover-shadow);
    color: var(--text-1);
  }

  .ctrl-icon-btn.is-accent {
    background-color: var(--ghost-bg);
    border-color: var(--ghost-border);
    color: var(--accent);
  }

  .ctrl-icon-btn.is-accent:hover,
  .ctrl-icon-btn.is-accent:active {
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
    box-shadow: var(--ghost-hover-shadow);
    color: var(--accent);
  }

  .ctrl-icon-btn.is-primary {
    background-color: var(--btn-primary-bg);
    border-color: transparent;
    box-shadow: none;
    color: #ffffff;
  }

  .ctrl-icon-btn.is-primary:hover,
  .ctrl-icon-btn.is-primary:active {
    background-color: var(--btn-primary-hover-bg);
    border-color: transparent;
    color: #ffffff;
  }

  .intro-skip-pill {
    flex: 0 0 auto;
    min-height: 34px;
    height: 34px;
    font-size: calc(13.5px * var(--app-zoom, 1));
  }

  .toolbar {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: nowrap;
    gap: 8px;
    padding: 2px 14px 8px;
    color: var(--text-2);
  }

  .toolbar-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .paste-url-form {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0 14px 10px;
  }

  .paste-url-row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-width: 0;
  }

  .paste-url-input {
    flex: 1 1 0;
    width: 0;
    min-width: 0;
    min-height: 36px;
    padding: 6px 14px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border);
    background-color: var(--bg-elevated);
    color: var(--text-1);
    font-size: 16px;
  }

  .paste-url-input:focus {
    outline: 1px solid var(--accent);
    outline-offset: 1px;
  }

  .pill-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 34px;
    padding: 6px 14px;
    border-radius: var(--radius-pill);
    background-color: var(--ghost-bg);
    border: 1px solid var(--ghost-border);
    box-shadow: var(--ghost-shadow);
    color: var(--text-2);
    font-size: calc(15px * var(--app-zoom, 1));
    font-weight: 500;
    line-height: 1;
    white-space: nowrap;
    flex-shrink: 0;
    transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
  }

  .pill-btn:hover:not(:disabled),
  .pill-btn:active:not(:disabled) {
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
    box-shadow: var(--ghost-hover-shadow);
    color: var(--text-1);
  }

  .pill-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .pill-btn.is-accent {
    background-color: var(--ghost-bg);
    border-color: var(--ghost-border);
    color: var(--text-1);
    font-weight: 600;
  }

  .pill-btn.is-accent :global(svg) {
    color: var(--accent);
  }

  .pill-btn.is-accent:hover:not(:disabled),
  .pill-btn.is-accent:active:not(:disabled) {
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
    box-shadow: var(--ghost-hover-shadow);
    color: var(--text-1);
  }

  .pill-btn.is-primary {
    background-color: var(--btn-primary-bg);
    border-color: transparent;
    box-shadow: none;
    color: #ffffff;
    font-weight: 600;
    min-height: 34px;
    padding-inline: 16px;
  }

  .pill-btn.is-primary:hover:not(:disabled),
  .pill-btn.is-primary:active:not(:disabled) {
    background-color: var(--btn-primary-hover-bg);
    border-color: transparent;
    color: #ffffff;
    filter: none;
  }

  .pill-btn.is-primary:disabled {
    background-color: var(--btn-disabled-bg);
    color: var(--btn-disabled-fg);
    opacity: 1;
    cursor: default;
  }

  .show-group-heading {
    margin: 14px 0 6px;
    padding-inline: 14px;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-3);
  }

  .audio-list {
    display: flex;
    flex-direction: column;
  }

  .audio-card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 18px 14px;
    border-radius: 0;
    background: transparent;
    transition: background-color 150ms ease;
  }

  .audio-card::after {
    content: '';
    position: absolute;
    inset-inline: 14px;
    inset-block-end: 0;
    height: 1px;
    background-color: var(--story-divider);
    pointer-events: none;
    transition: opacity 150ms ease;
  }

  .audio-card:last-of-type::after {
    display: none;
  }

  @media (min-width: 901px), (hover: hover) and (pointer: fine) {
    .audio-card:hover {
      background: var(--bg-subtle);
      border-radius: 10px;
    }

    .audio-card:hover::after,
    .audio-card:has(+ .audio-card:hover)::after {
      opacity: 0;
    }
  }

  .audio-card.is-played {
    opacity: 0.62;
  }

  /* Float artwork inside flow-root so episode copy wraps full-width underneath; overflow: clip avoids creating a BFC. */
  .podcast-head {
    display: flow-root;
  }

  .episode-copy {
    display: block;
    min-width: 0;
  }

  .episode-art,
  .episode-art-fallback {
    float: right;
    margin: 2px 0 6px 12px;
    width: 88px;
    height: 88px;
    border-radius: 10px;
    object-fit: cover;
    background-color: var(--bg-elevated);
  }

  .episode-art-fallback {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-3);
  }

  .progress-track {
    width: 100%;
    height: 2.5px;
    border-radius: var(--radius-pill);
    background-color: var(--hairline);
    overflow: hidden;
  }

  .progress-fill {
    display: block;
    height: 100%;
    background-color: var(--accent);
    border-radius: var(--radius-pill);
  }

  .card-top,
  .podcast-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .meta-line {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    min-width: 0;
    font-size: calc(13px * var(--text-scale, 1) * var(--app-zoom, 1));
    color: var(--text-3);
  }

  .meta-sub {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
    font-size: 0.92em;
    line-height: 1.2;
  }

  .source-name {
    font-weight: 550;
    line-height: 1.25;
    color: var(--text-2);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dur-label {
    font-variant-numeric: tabular-nums;
  }

  .status-pill {
    padding: 1px 7px;
    border-radius: var(--radius-pill);
    background-color: var(--bg-elevated);
    font-size: 11px;
    font-weight: 600;
    color: var(--text-2);
  }

  .status-pill.is-error {
    background-color: var(--danger-bg);
    color: var(--danger);
  }

  .card-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .icon-act {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    border-radius: var(--radius-pill);
    color: var(--text-3);
  }

  .icon-act:hover:not(:disabled) {
    background-color: var(--bg-elevated);
    color: var(--text-1);
  }

  .icon-act:disabled {
    opacity: 0.28;
    cursor: default;
  }

  .icon-act.is-accent {
    color: var(--accent);
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .icon-act:not(.is-accent):not(.play-circle) {
      color: var(--text-2);
      opacity: 0.85;
    }
  }

  .play-circle {
    background-color: var(--accent-soft);
    color: var(--accent);
  }

  .play-circle.is-playing {
    background-color: var(--accent);
    color: #ffffff;
  }

  .card-title {
    font-family: var(--font-reading);
    font-size: calc(19px * var(--title-scale, 1) * var(--app-zoom, 1));
    line-height: 1.32;
    font-weight: 550;
    color: var(--text-1);
  }

  .card-excerpt {
    font-family: var(--font-reading);
    font-size: calc(17px * var(--text-scale, 1) * var(--app-zoom, 1));
    line-height: 1.46;
    color: var(--text-2);
    display: -webkit-box;
    -webkit-line-clamp: var(--excerpt-lines, 4);
    line-clamp: var(--excerpt-lines, 4);
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .card-merged-copy {
    font-family: var(--font-reading);
    font-size: calc(17px * var(--text-scale, 1) * var(--app-zoom, 1));
    line-height: 1.46;
    color: var(--text-2);
    display: -webkit-box;
    -webkit-line-clamp: var(--excerpt-lines, 4);
    line-clamp: var(--excerpt-lines, 4);
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  @media (max-resolution: 1.25dppx) {
    .select-pill,
    .pill-btn {
      font-size: round(nearest, calc(15px * var(--app-zoom, 1)), 1px);
    }

    .intro-skip-pill {
      font-size: round(nearest, calc(13.5px * var(--app-zoom, 1)), 1px);
    }

    .sort-menu-item {
      font-size: round(nearest, calc(15px * var(--app-zoom, 1)), 1px);
    }

    .card-title {
      font-size: round(nearest, calc(19px * var(--title-scale, 1) * var(--app-zoom, 1)), 1px);
    }

    .card-excerpt,
    .card-merged-copy {
      font-size: round(nearest, calc(17px * var(--text-scale, 1) * var(--app-zoom, 1)), 1px);
    }
  }

  .merged-title {
    font-weight: 550;
    color: var(--text-1);
  }

  .merged-excerpt {
    font-weight: 400;
    color: var(--text-2);
  }

  .podcast-card .card-excerpt {
    margin-block-start: 6px;
    display: block;
    overflow: clip;
    -webkit-line-clamp: unset;
    line-clamp: unset;
    max-height: calc(var(--excerpt-lines, 4) * 1.46em + 0.1em);
  }

  .podcast-card .card-merged-copy {
    display: block;
    overflow: clip;
    -webkit-line-clamp: unset;
    line-clamp: unset;
    max-height: calc(var(--excerpt-lines, 4) * 1.46em + 0.1em);
  }

  .error-note {
    font-size: 13.5px;
    color: var(--danger);
  }

  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 8px;
    min-height: 240px;
    padding: 32px 16px;
  }

  .empty-title {
    font-size: 20px;
    font-weight: 650;
    color: var(--text-1);
  }

  .empty-copy {
    font-size: 16px;
    color: var(--text-3);
    max-width: 360px;
    line-height: 1.45;
  }

  /* Keep visibility toggle after .subbar-actions, .toolbar, and .pill-btn so it wins the cascade. */
  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .desk-only {
      display: none;
    }
  }
</style>
