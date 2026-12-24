<script lang="ts">
  import Icon from './Icon.svelte';
  import { formatRelativeTime, getHostname, isSafeHttpUrl } from '../lib/sanitize';
  import { appStore } from '../state/app.svelte';
  import type { Story } from '../types';

  interface Props {
    story: Story;
    favicon?: string;
    lead?: boolean;
    durable?: boolean;
  }

  let { story, favicon, lead = false, durable = false }: Props = $props();

  const href = $derived(isSafeHttpUrl(story.link) ? story.link : '#');
  const timeLabel = $derived(formatRelativeTime(story.publishedAt));
  const fallbackHost = $derived(getHostname(story.link || story.feedUrl));
  const showImage = $derived(appStore.showImages && isSafeHttpUrl(story.image));
  const inLater = $derived(appStore.isReadLater(story.link));
  const isSaved = $derived(appStore.isSaved(story.link));
  const inVoice = $derived(appStore.isInVoiceQueue(story.link));
  let imageFailed = $state(false);

  function stopAndRun(event: MouseEvent, fn: () => void): void {
    event.preventDefault();
    event.stopPropagation();
    fn();
  }
</script>

<article class="media-card">
  <div class="source-row">
    <div class="source-meta">
      {#if favicon}
        <img
          src={favicon}
          alt=""
          class="source-icon"
          loading="lazy"
          referrerpolicy="no-referrer"
        />
      {:else}
        <span class="source-dot" aria-hidden="true"></span>
      {/if}
      <span class="source-name">{story.source || fallbackHost}</span>
      {#if timeLabel}
        <span class="source-time">{timeLabel}</span>
      {/if}
    </div>

    <div class="triage-actions">
      {#if !durable}
        <button
          type="button"
          class="act-btn"
          aria-label="Mark read"
          title="Mark read"
          onclick={(e) => stopAndRun(e, () => void appStore.markRead(story))}
        >
          <Icon name="check" size={16} />
        </button>
      {/if}
      <button
        type="button"
        class={['act-btn', inLater && 'active']}
        aria-label={inLater ? 'Remove from Read Later' : 'Add to Read Later'}
        aria-pressed={inLater}
        title={inLater ? 'Remove from Read Later' : 'Read Later'}
        onclick={(e) => stopAndRun(e, () => void appStore.toggleReadLater(story))}
      >
        <Icon name="bookmark" size={15} filled={inLater} />
      </button>
      <button
        type="button"
        class={['act-btn', inVoice && 'active']}
        aria-label={inVoice ? 'Remove from Listen Later' : 'Add to Listen Later'}
        aria-pressed={inVoice}
        title={inVoice ? 'Remove from Listen Later' : 'Listen Later'}
        onclick={(e) => stopAndRun(e, () => void appStore.toggleListenLater(story))}
      >
        <Icon name="headphones" size={15} filled={inVoice} />
      </button>
      <button
        type="button"
        class={['act-btn', isSaved && 'active']}
        aria-label={isSaved ? 'Unsave' : 'Save'}
        aria-pressed={isSaved}
        title={isSaved ? 'Unsave' : 'Save'}
        onclick={(e) => stopAndRun(e, () => void appStore.toggleSaved(story))}
      >
        <Icon name="star" size={15} filled={isSaved} />
      </button>
    </div>
  </div>

  <a {href} target="_blank" rel="noopener noreferrer" class="card-body-link">
    <h2 class="card-title">{story.title}</h2>

    {#if story.excerpt && appStore.excerptLines > 0}
      <p class={['card-excerpt', appStore.excerptLines === 4 && 'clamp-4']}>{story.excerpt}</p>
    {/if}

    {#if showImage && !imageFailed}
      <div class="card-media">
        <img
          src={story.image}
          alt=""
          class="card-image"
          loading={lead ? 'eager' : 'lazy'}
          fetchpriority={lead ? 'high' : undefined}
          referrerpolicy="no-referrer"
          onerror={() => (imageFailed = true)}
        />
      </div>
    {/if}
  </a>
</article>

<style>
  .media-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 16px 14px;
    border-radius: var(--radius-md);
    border-block-end: 1px solid var(--hairline);
    transition: background-color 120ms ease;
  }

  .media-card:hover {
    background-color: var(--bg-subtle);
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .media-card {
      padding: 15px 0;
      border-radius: 0;
    }

    .media-card:hover {
      background-color: transparent;
    }
  }

  .source-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .source-meta {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: calc(13px * var(--app-scale));
    color: var(--text-3);
    min-width: 0;
  }

  .source-icon {
    width: 16px;
    height: 16px;
    border-radius: 4px;
    object-fit: cover;
    flex-shrink: 0;
  }

  .source-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background-color: var(--accent);
    flex-shrink: 0;
  }

  .source-name {
    font-weight: 550;
    color: var(--text-2);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .source-time {
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }

  .triage-actions {
    display: flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
  }

  .act-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    border-radius: var(--radius-pill);
    color: var(--text-3);
  }

  .act-btn:hover {
    background-color: var(--bg-elevated);
    color: var(--text-1);
  }

  .act-btn.active {
    color: var(--accent);
  }

  .card-body-link {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
  }

  .card-title {
    font-size: calc(18px * var(--app-scale));
    line-height: 1.32;
    font-weight: 650;
    letter-spacing: -0.012em;
    color: var(--text-1);
    text-wrap: pretty;
  }

  .card-excerpt {
    font-size: calc(15px * var(--app-scale));
    line-height: 1.48;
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

  .card-media {
    margin-block-start: 4px;
    border-radius: var(--radius-md);
    overflow: hidden;
    background-color: var(--bg-elevated);
    aspect-ratio: 16 / 9;
  }

  .card-image {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
