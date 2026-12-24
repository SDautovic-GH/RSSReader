<script lang="ts">
  import Icon from './Icon.svelte';
  import { formatRelativeTime, getHostname, isSafeHttpUrl, safeSetHTML } from '../lib/sanitize';
  import { countWords, isNewsletterStory, tidyArticle, tidyEmail } from '../lib/tidyArticle';
  import { appStore } from '../state/app.svelte';
  import type { Story } from '../types';

  interface Props {
    story: Story;
  }

  let { story }: Props = $props();

  let bodyEl: HTMLDivElement | undefined = $state();
  let lightboxEl: HTMLDialogElement | undefined = $state();
  let lightboxSrc = $state('');
  let lightboxAlt = $state('');
  let leadFailed = $state(false);
  let bodyHasMedia = $state(false);

  const href = $derived(isSafeHttpUrl(story.link) ? story.link : '#');
  const host = $derived(getHostname(story.link));
  const favicon = $derived(appStore.getFavicon(story));
  const inLater = $derived(appStore.isReadLater(story.link));
  const isSaved = $derived(appStore.isSaved(story.link));
  const inVoice = $derived(appStore.isInVoiceQueue(story.link));
  const isRead = $derived(appStore.isStoryReadLink(story.link));
  const isNewsletter = $derived(isNewsletterStory(story));

  const READER_ELEMENTS = [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'a', 'img', 'figure', 'figcaption',
    'blockquote', 'ul', 'ol', 'li', 'pre', 'code', 'table', 'thead', 'tbody',
    'tr', 'th', 'td', 'hr', 'br', 'strong', 'em', 'b', 'i', 'u', 's',
    'sup', 'sub', 'span', 'div', 'video', 'audio', 'source',
  ];
  const READER_ATTRIBUTES = [
    'href', 'target', 'rel', 'src', 'alt', 'title', 'class', 'loading',
    'referrerpolicy', 'controls', 'poster', 'type', 'colspan', 'rowspan',
  ];

  $effect(() => {
    const html = story.body;
    const target = bodyEl;
    if (!target || !html) {
      bodyHasMedia = false;
      return;
    }

    let cancelled = false;
    void safeSetHTML(target, html, {
      elements: READER_ELEMENTS,
      attributes: READER_ATTRIBUTES,
    }).then(() => {
      if (cancelled || !target.isConnected) return;
      if (isNewsletter) {
        tidyEmail(target);
      } else {
        tidyArticle(target);
      }
      bodyHasMedia = Boolean(target.querySelector('img, video, picture'));
      target.querySelectorAll('img').forEach((img) => {
        img.addEventListener('error', () => {
          img.setAttribute('data-broken', '1');
          const fig = img.closest('figure');
          if (fig && !fig.querySelector('img:not([data-broken])')) fig.remove();
          else img.remove();
        });
        img.addEventListener('click', () => {
          const src = img.currentSrc || img.src;
          if (!src) return;
          lightboxSrc = src;
          lightboxAlt = img.alt || '';
          lightboxEl?.showModal();
        });
      });
    });

    return () => {
      cancelled = true;
    };
  });

  const dateText = $derived.by(() => {
    if (!story.publishedAt) return '';
    const rel = formatRelativeTime(story.publishedAt);
    const full = new Date(story.publishedAt).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    return rel ? `${full} · ${rel}` : full;
  });

  const hasThinBody = $derived(countWords(story.body) < 120);
  const showLeadImage = $derived(
    appStore.showImages && isSafeHttpUrl(story.image) && !leadFailed && !bodyHasMedia,
  );
</script>

<article class="reader-view">
  <div class="reader-toolbar">
    <button
      type="button"
      class="back-btn"
      onclick={() => appStore.closeStory()}
      aria-label="Back to list"
    >
      <Icon name="arrow-left" size={18} />
      <span>Back</span>
    </button>

    <div class="reader-actions">
      <button
        type="button"
        class={['tool-btn', inLater && 'active']}
        aria-label={inLater ? 'Remove from Read Later' : 'Read Later'}
        title={inLater ? 'Remove from Read Later' : 'Read Later'}
        onclick={() => void appStore.toggleReadLater(story)}
      >
        <Icon name="bookmark" size={17} filled={inLater} />
      </button>
      <button
        type="button"
        class={['tool-btn', inVoice && 'active']}
        aria-label={inVoice ? 'Remove from Listen Later' : 'Listen Later'}
        title={inVoice ? 'Remove from Listen Later' : 'Listen Later'}
        onclick={() => void appStore.toggleListenLater(story)}
      >
        <Icon name="headphones" size={17} filled={inVoice} />
      </button>
      <button
        type="button"
        class={['tool-btn', isSaved && 'active']}
        aria-label={isSaved ? 'Unsave' : 'Save'}
        title={isSaved ? 'Unsave' : 'Save'}
        onclick={() => void appStore.toggleSaved(story)}
      >
        <Icon name="star" size={17} filled={isSaved} />
      </button>
      <button
        type="button"
        class={['tool-btn', !isRead && 'active']}
        aria-label={isRead ? 'Mark unread' : 'Mark read'}
        title={isRead ? 'Mark unread' : 'Mark read'}
        onclick={() => void appStore.toggleStoryRead(story)}
      >
        <Icon name="check" size={17} />
      </button>
      <a
        {href}
        target="_blank"
        rel="noopener noreferrer"
        class="tool-btn"
        aria-label="Open original article"
        title="Open original"
      >
        <Icon name="external" size={16} />
      </a>
    </div>
  </div>

  <div class="reader-article">
    <div class="reader-meta">
      {#if favicon}
        <img src={favicon} alt="" class="meta-icon" referrerpolicy="no-referrer" />
      {/if}
      <span class="meta-source">{story.source || host}</span>
      {#if story.author && story.author !== story.source}
        <span class="meta-sep">·</span>
        <span>{story.author}</span>
      {/if}
      {#if dateText}
        <span class="meta-sep">·</span>
        <span>{dateText}</span>
      {/if}
    </div>

    <h1 class="reader-title">
      <a {href} target="_blank" rel="noopener noreferrer">{story.title}</a>
    </h1>

    {#if appStore.extractingStory}
      <p class="extract-note">Loading full article…</p>
    {/if}

    {#if showLeadImage}
      <figure class="lead-figure">
        <img
          src={story.image}
          alt=""
          class="lead-img"
          referrerpolicy="no-referrer"
          onerror={() => (leadFailed = true)}
        />
      </figure>
    {/if}

    {#if story.body}
      <div bind:this={bodyEl} class={['reader-prose', isNewsletter && 'is-newsletter']}></div>
    {:else if story.excerpt}
      <div class="reader-prose">
        <p>{story.excerpt}</p>
      </div>
    {/if}

    {#if hasThinBody && !appStore.extractingStory && isSafeHttpUrl(story.link)}
      <div class="open-original-wrap">
        <a {href} target="_blank" rel="noopener noreferrer" class="open-original-btn">
          <span>Read full story at {host || 'source'}</span>
          <Icon name="external" size={15} />
        </a>
      </div>
    {/if}
  </div>
</article>

<dialog
  bind:this={lightboxEl}
  class="lightbox"
  onclick={(e) => {
    if (e.target === lightboxEl) lightboxEl?.close();
  }}
>
  <button type="button" class="lightbox-close" onclick={() => lightboxEl?.close()} aria-label="Close image">
    <Icon name="x" size={20} />
  </button>
  {#if lightboxSrc}
    <img src={lightboxSrc} alt={lightboxAlt} class="lightbox-img" referrerpolicy="no-referrer" />
  {/if}
</dialog>

<style>
  .reader-view {
    display: flex;
    flex-direction: column;
    min-height: 100%;
  }

  .reader-toolbar {
    position: sticky;
    inset-block-start: 0;
    z-index: 15;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 4px 10px;
    margin-block-end: 14px;
    background-color: var(--bg-canvas);
    border-block-end: 1px solid var(--hairline);
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .reader-toolbar {
      padding: 8px 12px 10px;
    }

    .reader-article {
      padding-inline: 16px;
    }
  }

  .back-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 36px;
    padding: 4px 10px 4px 4px;
    border-radius: var(--radius-pill);
    font-size: 14.5px;
    font-weight: 600;
    color: var(--accent);
  }

  .back-btn:hover {
    background-color: var(--accent-soft);
  }

  .reader-actions {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .tool-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    border-radius: var(--radius-pill);
    color: var(--text-3);
  }

  .tool-btn:hover {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .tool-btn.active {
    color: var(--accent);
  }

  .reader-article {
    max-width: 680px;
    width: 100%;
    margin-inline: auto;
    padding-block-end: 40px;
  }

  .reader-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    font-size: calc(13px * var(--app-scale));
    color: var(--text-3);
    margin-block-end: 10px;
  }

  .meta-icon {
    width: 16px;
    height: 16px;
    border-radius: 3px;
    object-fit: cover;
  }

  .meta-source {
    font-weight: 600;
    color: var(--text-2);
  }

  .reader-title {
    font-size: calc(26px * var(--app-scale));
    line-height: 1.24;
    font-weight: 720;
    letter-spacing: -0.025em;
    color: var(--text-1);
    margin-block-end: 18px;
    text-wrap: balance;
  }

  .reader-title a:hover {
    color: var(--link);
  }

  .extract-note {
    font-size: 13px;
    color: var(--text-3);
    margin-block-end: 14px;
  }

  .lead-figure {
    margin: 0 0 22px;
  }

  .lead-img {
    width: 100%;
    max-height: 440px;
    object-fit: cover;
    border-radius: var(--radius-md);
    background-color: var(--bg-elevated);
  }

  .reader-prose {
    font-size: calc(17px * var(--app-scale));
    line-height: 1.68;
    color: var(--text-2);
    overflow-wrap: break-word;
  }

  .reader-prose :global(p) {
    margin-block-end: 1.05em;
  }

  .reader-prose :global(h1),
  .reader-prose :global(h2),
  .reader-prose :global(h3),
  .reader-prose :global(h4) {
    color: var(--text-1);
    font-weight: 680;
    line-height: 1.3;
    margin-block: 1.35em 0.55em;
  }

  .reader-prose :global(h2) {
    font-size: 1.25em;
  }

  .reader-prose :global(h3) {
    font-size: 1.12em;
  }

  .reader-prose :global(a) {
    color: var(--link);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .reader-prose :global(blockquote) {
    margin: 1.1em 0;
    padding: 0.25em 0 0.25em 16px;
    border-inline-start: 3px solid var(--rule);
    color: var(--text-2);
  }

  .reader-prose :global(ul),
  .reader-prose :global(ol) {
    padding-inline-start: 1.4em;
    margin-block-end: 1em;
    list-style: revert;
  }

  .reader-prose :global(li) {
    margin-block-end: 0.35em;
  }

  .reader-prose :global(img) {
    max-width: 100%;
    height: auto;
    border-radius: var(--radius-sm);
    margin-block: 14px;
    cursor: zoom-in;
  }

  .reader-prose :global(figure) {
    margin: 16px 0;
  }

  .reader-prose :global(figcaption) {
    font-size: 0.85em;
    color: var(--text-3);
    margin-block-start: 6px;
  }

  .reader-prose :global(pre) {
    overflow-x: auto;
    padding: 12px 14px;
    border-radius: var(--radius-sm);
    background-color: var(--bg-elevated);
    border: 1px solid var(--hairline);
    font-size: 0.88em;
    margin-block: 14px;
  }

  .reader-prose :global(code) {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.9em;
  }

  .reader-prose :global(hr) {
    border: none;
    border-block-start: 1px solid var(--rule);
    margin-block: 22px;
  }

  .reader-prose.is-newsletter :global(table) {
    display: block;
    width: 100%;
    max-width: 100%;
    overflow-x: auto;
    border-collapse: collapse;
  }

  .open-original-wrap {
    margin-block-start: 28px;
  }

  .open-original-btn {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 42px;
    padding-inline: 18px;
    border-radius: var(--radius-pill);
    background-color: var(--accent);
    color: #ffffff;
    font-size: 14.5px;
    font-weight: 600;
  }

  .lightbox {
    max-width: 96vw;
    max-height: 92vh;
    padding: 0;
    border: none;
    background: transparent;
    overflow: visible;
  }

  .lightbox::backdrop {
    background-color: rgba(0, 0, 0, 0.88);
  }

  .lightbox-img {
    max-width: 94vw;
    max-height: 88vh;
    border-radius: 8px;
    object-fit: contain;
  }

  .lightbox-close {
    position: fixed;
    inset-block-start: 16px;
    inset-inline-end: 16px;
    width: 40px;
    height: 40px;
    border-radius: var(--radius-pill);
    background-color: rgba(255, 255, 255, 0.16);
    color: #ffffff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
</style>
