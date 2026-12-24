<script lang="ts">
  import Icon from './Icon.svelte';
  import { formatRelativeTime, isSafeHttpUrl } from '../lib/sanitize';
  import { appStore } from '../state/app.svelte';
  import { audioStore, formatAudioTime, parseDurationSeconds } from '../state/audio.svelte';

  const filteredVoice = $derived(
    appStore.showPlayedAudio
      ? appStore.voiceQueueItems
      : appStore.voiceQueueItems.filter((v) => !v.played),
  );

  const filteredEpisodes = $derived(
    appStore.showPlayedAudio
      ? appStore.podcastEpisodes
      : appStore.podcastEpisodes.filter((e) => !e.played),
  );

  const hasPlayedVoice = $derived(appStore.voiceQueueItems.some((v) => v.played));
  const hasPlayedPodcasts = $derived(appStore.podcastEpisodes.some((e) => e.played));

  function showTitleFor(podcastId: string): string {
    return appStore.podcastShows.find((s) => s.id === podcastId)?.title ?? 'Podcast';
  }

  function artworkFor(podcastId: string, epImg: string): string {
    if (isSafeHttpUrl(epImg)) return epImg;
    const show = appStore.podcastShows.find((s) => s.id === podcastId);
    const candidate = show?.artwork || show?.image || '';
    return isSafeHttpUrl(candidate) ? candidate : '';
  }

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
    <div class="toolbar">
      <span class="toolbar-meta">
        {appStore.unplayedVoiceCount} unplayed
      </span>
      {#if hasPlayedVoice}
        <button
          type="button"
          class="pill-btn"
          onclick={() => (appStore.showPlayedAudio = !appStore.showPlayedAudio)}
        >
          {appStore.showPlayedAudio ? 'Hide played' : 'Show played'}
        </button>
      {/if}
    </div>

    {#if filteredVoice.length === 0}
      <section class="empty-state">
        <h2 class="empty-title">Listen Later is clear</h2>
        <p class="empty-copy">
          Tap the headphones icon on any story card to queue it for audio playback.
        </p>
      </section>
    {:else}
      <div class="audio-list">
        {#each filteredVoice as item (item.link)}
          <article class={['audio-card', item.played && 'is-played']}>
            <div class="card-top">
              <div class="meta-line">
                <span class="source-name">{item.source || 'Listen Later'}</span>
                <span class={['status-pill', item.status === 'error' && 'is-error']}>
                  {statusLabel(item.status, item.played)}
                </span>
                {#if parseDurationSeconds(item.duration, item.durationSec) > 0}
                  <span class="dur-label">
                    {formatAudioTime(parseDurationSeconds(item.duration, item.durationSec))}
                  </span>
                {/if}
              </div>

              <div class="card-actions">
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

            <a
              href={isSafeHttpUrl(item.link) ? item.link : '#'}
              target="_blank"
              rel="noopener noreferrer"
              class="card-title"
            >
              {item.title}
            </a>

            {#if item.excerpt && appStore.excerptLines > 0}
              <p class={['card-excerpt', appStore.excerptLines === 4 && 'clamp-4']}>{item.excerpt}</p>
            {/if}

            {#if item.errorMsg}
              <p class="error-note">{item.errorMsg}</p>
            {/if}
          </article>
        {/each}
      </div>
    {/if}
  {:else}
    {#if appStore.podcastShows.length > 0}
      <div class="shows-bar" role="group" aria-label="Filter by podcast">
        <button
          type="button"
          class={['show-pill', appStore.selectedPodcastId === null && 'active']}
          onclick={() => (appStore.selectedPodcastId = null)}
        >
          All Shows
        </button>
        {#each appStore.podcastShows as show (show.id)}
          <button
            type="button"
            class={['show-pill', appStore.selectedPodcastId === show.id && 'active']}
            onclick={() => (appStore.selectedPodcastId = show.id)}
          >
            <span class="truncate">{show.title}</span>
            {#if appStore.unplayedCountForShow(show.id) > 0}
              <span class="pill-count">{appStore.unplayedCountForShow(show.id)}</span>
            {/if}
          </button>
        {/each}
      </div>
    {/if}

    <div class="toolbar">
      <span class="toolbar-meta">
        {appStore.unplayedPodcastCount} unplayed
      </span>
      {#if hasPlayedPodcasts}
        <button
          type="button"
          class="pill-btn"
          onclick={() => (appStore.showPlayedAudio = !appStore.showPlayedAudio)}
        >
          {appStore.showPlayedAudio ? 'Hide played' : 'Show played'}
        </button>
      {/if}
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
        {#each filteredEpisodes as ep (`${ep.podcastId}:${ep.id}`)}
          <article class={['audio-card podcast-card', ep.played && 'is-played']}>
            <div class="podcast-row">
              {#if appStore.showImages && artworkFor(ep.podcastId, ep.image)}
                <img
                  src={artworkFor(ep.podcastId, ep.image)}
                  alt=""
                  class="episode-art"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                />
              {:else}
                <div class="episode-art-fallback" aria-hidden="true">
                  <Icon name="podcast" size={24} />
                </div>
              {/if}

              <div class="episode-content">
                <div class="card-top">
                  <div class="meta-line">
                    {#if !appStore.selectedPodcastId}
                      <span class="source-name">
                        {ep.showTitle || ep.podcastTitle || showTitleFor(ep.podcastId)}
                      </span>
                    {/if}
                    {#if ep.publishedAt > 0}
                      <span class="dur-label">{formatRelativeTime(ep.publishedAt)}</span>
                    {/if}
                    {#if parseDurationSeconds(ep.duration, ep.durationSec) > 0}
                      <span class="dur-label">
                        {formatAudioTime(parseDurationSeconds(ep.duration, ep.durationSec))}
                      </span>
                    {/if}
                  </div>

                  <div class="card-actions">
                    {#if ep.audioUrl}
                      <button
                        type="button"
                        class={[
                          'icon-act',
                          audioStore.track?.key === `p:${ep.podcastId}:${ep.id}` &&
                            audioStore.playing &&
                            'is-accent',
                        ]}
                        aria-label={
                          audioStore.track?.key === `p:${ep.podcastId}:${ep.id}` &&
                          audioStore.playing
                            ? 'Pause episode'
                            : 'Play episode'
                        }
                        onclick={() => appStore.playEpisode(ep)}
                      >
                        <Icon
                          name={
                            audioStore.track?.key === `p:${ep.podcastId}:${ep.id}` &&
                            audioStore.playing
                              ? 'pause'
                              : 'play'
                          }
                          size={16}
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

                <h2 class="card-title">{ep.title}</h2>
                {#if ep.excerpt && appStore.excerptLines > 0}
                  <p class={['card-excerpt', appStore.excerptLines === 4 && 'clamp-4']}>
                    {ep.excerpt}
                  </p>
                {/if}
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
    gap: 6px;
  }

  .shows-bar {
    display: flex;
    gap: 8px;
    overflow-x: auto;
    padding: 4px 14px 8px;
    scrollbar-width: none;
  }

  .shows-bar::-webkit-scrollbar {
    display: none;
  }

  .show-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding-inline: 12px;
    border-radius: var(--radius-pill);
    background-color: var(--bg-elevated);
    border: 1px solid var(--hairline);
    color: var(--text-2);
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .show-pill.active {
    background-color: var(--accent-soft);
    border-color: transparent;
    color: var(--accent);
    font-weight: 600;
  }

  .pill-count {
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    opacity: 0.8;
  }

  .truncate {
    max-width: 180px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 4px 14px 10px;
    font-size: 13px;
    color: var(--text-3);
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .shows-bar,
    .toolbar {
      padding-inline: 14px;
    }
  }

  .pill-btn {
    min-height: 28px;
    padding-inline: 10px;
    border-radius: var(--radius-pill);
    background-color: var(--bg-elevated);
    color: var(--text-2);
    font-size: 12.5px;
    font-weight: 500;
  }

  .pill-btn:hover {
    color: var(--text-1);
  }

  .audio-list {
    display: flex;
    flex-direction: column;
  }

  .audio-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0 0 18px 0;
    padding: 14px;
    border-radius: 0 0 12px 12px;
    background: linear-gradient(to top, var(--mc-text-stop-1) 0%, var(--mc-text-stop-2) 48%, transparent 94%);
    transition: background 150ms ease;
  }

  @media (min-width: 901px), (hover: hover) and (pointer: fine) {
    .audio-card:hover {
      background: linear-gradient(to top, var(--mc-text-hover-1) 0%, var(--mc-text-hover-2) 48%, transparent 95%);
    }
  }

  .audio-card.is-played {
    opacity: 0.62;
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .audio-card {
      margin-block-end: 16px;
    }
  }

  .podcast-row {
    display: flex;
    gap: 14px;
    align-items: flex-start;
  }

  .episode-art,
  .episode-art-fallback {
    width: 72px;
    height: 72px;
    border-radius: var(--radius-sm);
    flex-shrink: 0;
    object-fit: cover;
    background-color: var(--bg-elevated);
  }

  .episode-art-fallback {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-3);
  }

  .episode-content {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .meta-line {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex-wrap: wrap;
    font-size: calc(12.5px * var(--app-scale));
    color: var(--text-3);
  }

  .source-name {
    font-weight: 550;
    color: var(--text-2);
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
    gap: 2px;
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

  .icon-act:hover {
    background-color: var(--bg-elevated);
    color: var(--text-1);
  }

  .icon-act.is-accent {
    color: var(--accent);
  }

  .card-title {
    font-size: calc(16.5px * var(--app-scale));
    line-height: 1.32;
    font-weight: 650;
    color: var(--text-1);
  }

  .card-excerpt {
    font-size: calc(14.5px * var(--app-scale));
    line-height: 1.46;
    color: var(--text-2);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .card-excerpt.clamp-4 {
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }

  .error-note {
    font-size: 12.5px;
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
    font-size: 17px;
    font-weight: 650;
    color: var(--text-1);
  }

  .empty-copy {
    font-size: 14px;
    color: var(--text-3);
    max-width: 360px;
    line-height: 1.45;
  }
</style>
