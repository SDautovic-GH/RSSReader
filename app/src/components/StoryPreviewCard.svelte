<script lang="ts">
  import Icon from './Icon.svelte';
  import { formatRelativeTime, getHostname, isSafeHttpUrl } from '../lib/sanitize';
  import type { Story } from '../types';

  interface Props {
    story: Story;
    favicon?: string;
    lead?: boolean;
  }

  let { story, favicon, lead = false }: Props = $props();

  const href = $derived(isSafeHttpUrl(story.link) ? story.link : '#');
  const timeLabel = $derived(formatRelativeTime(story.publishedAt));
  const fallbackHost = $derived(getHostname(story.link || story.feedUrl));
  const showImage = $derived(isSafeHttpUrl(story.image));
  let imageFailed = $state(false);
</script>

<article class="media-card">
  <a
    {href}
    target="_blank"
    rel="noopener noreferrer"
    class="card-link"
  >
    <div class="source-row">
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
      <span class="open-hint" aria-hidden="true"><Icon name="external" size={14} /></span>
    </div>

    <h2 class="card-title">{story.title}</h2>

    {#if story.excerpt}
      <p class="card-excerpt">{story.excerpt}</p>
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
    border-block-end: 1px solid var(--hairline);
  }

  .card-link {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 18px 14px;
    border-radius: var(--radius-md);
    transition: background-color 120ms ease;
  }

  .card-link:hover {
    background-color: var(--bg-subtle);
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .card-link {
      padding: 16px 0;
      border-radius: 0;
    }

    .card-link:hover {
      background-color: transparent;
    }
  }

  .source-row {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 13px;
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

  .open-hint {
    margin-inline-start: auto;
    display: inline-flex;
    color: var(--text-3);
    opacity: 0.65;
  }

  .card-title {
    font-size: 18px;
    line-height: 1.32;
    font-weight: 650;
    letter-spacing: -0.012em;
    color: var(--text-1);
    text-wrap: pretty;
  }

  .card-excerpt {
    font-size: 15px;
    line-height: 1.48;
    color: var(--text-2);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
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
