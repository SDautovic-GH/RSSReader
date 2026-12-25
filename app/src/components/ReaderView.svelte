<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import { isBlueskyFeed } from '../engine/clientFeeds';
  import { formatRelativeTime, getHostname, isSafeHttpUrl, safeSetHTML } from '../lib/sanitize';
  import { countWords, isNewsletterStory, tidyArticle, tidyEmail } from '../lib/tidyArticle';
  import { appStore } from '../state/app.svelte';
  import type { Story } from '../types';

  interface Props {
    story: Story;
  }

  let { story }: Props = $props();

  let readerEl: HTMLElement | undefined = $state();
  let bodyEl: HTMLDivElement | undefined = $state();
  let lightboxEl: HTMLDialogElement | undefined = $state();
  let lightboxSrc = $state('');
  let lightboxAlt = $state('');
  let leadFailed = $state(false);
  let bodyHasMedia = $state(false);
  let swipeAnim = $state<'next' | 'prev' | null>(null);
  let swipeTimer: ReturnType<typeof setTimeout> | null = null;

  function triggerSwipeAnim(dir: 'next' | 'prev'): void {
    if (swipeTimer) clearTimeout(swipeTimer);
    swipeAnim = null;
    requestAnimationFrame(() => {
      swipeAnim = dir;
      swipeTimer = setTimeout(() => {
        swipeAnim = null;
        swipeTimer = null;
      }, 220);
    });
  }

  $effect(() => {
    void story.link;
    leadFailed = false;
  });

  const href = $derived(isSafeHttpUrl(story.link) ? story.link : '#');
  const host = $derived(getHostname(story.link));
  const favicon = $derived(appStore.getFavicon(story));
  const inLater = $derived(appStore.isReadLater(story.link));
  const isSaved = $derived(appStore.isSaved(story.link));
  const inVoice = $derived(appStore.isInVoiceQueue(story.link));
  const isRead = $derived(appStore.isStoryReadLink(story.link));
  const isNewsletter = $derived(isNewsletterStory(story));
  const feedCategory = $derived(appStore.getFeedCategory(story));
  const isSocial = $derived(
    isBlueskyFeed(story.feedUrl) ||
      isBlueskyFeed(story.link) ||
      /mastodon\.|\/@[^/]+\/\d+|threads\.net|micro\.blog/i.test(story.link || '') ||
      /fediverse|mastodon|bluesky|social/i.test(`${story.category || ''} ${feedCategory}`),
  );

  const READER_ELEMENTS = [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'a', 'img', 'picture', 'figure', 'figcaption',
    'blockquote', 'ul', 'ol', 'li', 'pre', 'code', 'table', 'thead', 'tbody', 'tfoot',
    'caption', 'colgroup', 'col', 'tr', 'th', 'td', 'hr', 'br', 'strong', 'em', 'b', 'i',
    'u', 's', 'sup', 'sub', 'span', 'div', 'article', 'section', 'main', 'header', 'footer',
    'aside', 'center', 'small', 'mark', 'time', 'abbr', 'cite', 'q', 'dl', 'dt', 'dd',
    'details', 'summary', 'video', 'audio', 'source',
  ];
  const READER_ATTRIBUTES = [
    'href', 'target', 'rel', 'src', 'srcset', 'sizes', 'media', 'alt', 'title', 'class',
    'loading', 'referrerpolicy', 'controls', 'poster', 'type', 'colspan', 'rowspan',
  ];

  // Auto-hide the floating mobile Reader bars while scrolling down and restore on scroll up, near top, or at the end.
  onMount(() => {
    appStore.readerChromeTucked = false;
    const scroller = document.querySelector<HTMLElement>('.content-scroll');
    if (!scroller) return () => { appStore.readerChromeTucked = false; };
    let lastY = scroller.scrollTop;

    const onScroll = () => {
      const y = scroller.scrollTop;
      const maxScroll = scroller.scrollHeight - scroller.clientHeight;
      if (maxScroll < 80 || y < 60 || y >= maxScroll - 40) {
        appStore.readerChromeTucked = false;
        lastY = y;
        return;
      }
      const delta = y - lastY;
      if (delta > 8) {
        appStore.readerChromeTucked = true;
        lastY = y;
      } else if (delta < -8) {
        appStore.readerChromeTucked = false;
        lastY = y;
      }
    };

    scroller.addEventListener('scroll', onScroll, { passive: true });

    let sx = 0;
    let sy = 0;
    let st = 0;
    let tracking = false;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || lightboxEl?.open) {
        tracking = false;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('table, pre, code, .reader-toolbar')) {
        tracking = false;
        return;
      }
      const x = e.touches[0].clientX;
      // Leave 24px edges free for iOS Safari's native back/forward swipe gesture.
      if (x < 24 || x > window.innerWidth - 24) {
        tracking = false;
        return;
      }
      sx = x;
      sy = e.touches[0].clientY;
      st = Date.now();
      tracking = true;
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (!tracking || !e.changedTouches.length) {
        tracking = false;
        return;
      }
      tracking = false;
      const t = e.changedTouches[0];
      const dx = t.clientX - sx;
      const dy = t.clientY - sy;
      const dt = Date.now() - st;
      if (Math.abs(dx) >= 64 && Math.abs(dx) > Math.abs(dy) * 1.5 && (dt < 650 || Math.abs(dx) >= 100)) {
        if (dx < 0) {
          if (appStore.navigateReader(1)) triggerSwipeAnim('next');
          else appStore.notify('Last story');
        } else {
          if (appStore.navigateReader(-1)) triggerSwipeAnim('prev');
          else appStore.notify('First story');
        }
      }
    };
    const onTouchCancel = () => {
      tracking = false;
    };
    readerEl?.addEventListener('touchstart', onTouchStart, { passive: true });
    readerEl?.addEventListener('touchend', onTouchEnd, { passive: true });
    readerEl?.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      scroller.removeEventListener('scroll', onScroll);
      readerEl?.removeEventListener('touchstart', onTouchStart);
      readerEl?.removeEventListener('touchend', onTouchEnd);
      readerEl?.removeEventListener('touchcancel', onTouchCancel);
      if (swipeTimer) clearTimeout(swipeTimer);
      appStore.readerChromeTucked = false;
    };
  });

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

  const hasThinBody = $derived(!isSocial && countWords(story.body) < 120);
  const showLeadImage = $derived(
    appStore.showImages && isSafeHttpUrl(story.image) && !leadFailed && !bodyHasMedia,
  );
</script>

<article
  bind:this={readerEl}
  class={['reader-view', swipeAnim === 'next' && 'slide-next', swipeAnim === 'prev' && 'slide-prev']}
>
  <div class={['reader-toolbar', appStore.readerChromeTucked && 'is-tucked']}>
    <button
      type="button"
      class="back-btn"
      onclick={() => appStore.closeStory()}
      aria-label="Back"
      title="Back"
    >
      <Icon name="arrow-left" size={20} />
      <span class="back-label">Back</span>
    </button>

    <div class="reader-actions" role="toolbar" aria-label="Story actions">
      <button
        type="button"
        class={['tool-btn', 'unread-pill-btn', !isRead && 'is-on']}
        aria-label={isRead ? 'Mark unread' : 'Mark read'}
        aria-pressed={!isRead}
        title={isRead ? 'Mark unread (r)' : 'Mark read (r)'}
        onclick={() => void appStore.toggleStoryRead(story)}
      >
        <Icon name="unread-dot" size={17} filled={!isRead} />
        <span class="tool-label">{isRead ? 'Mark unread' : 'Unread'}</span>
      </button>
      <button
        type="button"
        class={['tool-btn', inLater && 'is-on']}
        aria-label={inLater ? 'Remove from Read Later' : 'Read Later'}
        aria-pressed={inLater}
        title={inLater ? 'Remove from Read Later' : 'Read Later'}
        onclick={() => void appStore.toggleReadLater(story)}
      >
        <Icon name="bookmark" size={17} filled={inLater} />
      </button>
      <button
        type="button"
        class={['tool-btn', inVoice && 'is-on']}
        aria-label={inVoice ? 'Remove from Listen Later' : 'Listen Later'}
        aria-pressed={inVoice}
        title={inVoice ? 'Remove from Listen Later' : 'Listen Later'}
        onclick={() => void appStore.toggleListenLater(story)}
      >
        <Icon name="headphones" size={17} filled={inVoice} />
      </button>
      <button
        type="button"
        class={['tool-btn', isSaved && 'is-on']}
        aria-label={isSaved ? 'Unsave' : 'Save'}
        aria-pressed={isSaved}
        title={isSaved ? 'Unsave' : 'Save'}
        onclick={() => void appStore.toggleSaved(story)}
      >
        <Icon name="star" size={17} filled={isSaved} />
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
    <div class={['reader-meta', isSocial && 'is-social-meta']}>
      {#if appStore.showSourceIcons && favicon}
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

    {#if !isSocial && story.title}
      <h1 class="reader-title">
        <a {href} target="_blank" rel="noopener noreferrer">{story.title}</a>
      </h1>
    {/if}

    {#if appStore.extractingStory}
      <p class="extract-note">Loading full article…</p>
    {/if}

    <div class="reader-body-surface">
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
    </div>

    <div class="reader-footer-actions">
      <button
        type="button"
        class="footer-back-btn"
        onclick={() => appStore.closeStory()}
        aria-label="Back"
      >
        <Icon name="arrow-left" size={16} />
        <span>Back</span>
      </button>

      {#if hasThinBody && !appStore.extractingStory && isSafeHttpUrl(story.link)}
        <a {href} target="_blank" rel="noopener noreferrer" class="open-original-btn">
          <span>Read at {host || 'source'}</span>
          <Icon name="external" size={15} />
        </a>
      {/if}
    </div>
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
    max-width: 100%;
    overflow-x: clip;
  }

  @keyframes reader-slide-next {
    from {
      opacity: 0.72;
      transform: translate3d(16px, 0, 0);
    }
    to {
      opacity: 1;
      transform: translate3d(0, 0, 0);
    }
  }

  @keyframes reader-slide-prev {
    from {
      opacity: 0.72;
      transform: translate3d(-16px, 0, 0);
    }
    to {
      opacity: 1;
      transform: translate3d(0, 0, 0);
    }
  }

  .reader-view.slide-next {
    animation: reader-slide-next 180ms ease-out;
  }

  .reader-view.slide-prev {
    animation: reader-slide-prev 180ms ease-out;
  }

  @media (prefers-reduced-motion: reduce) {
    .reader-view.slide-next,
    .reader-view.slide-prev {
      animation: none;
    }
  }

  .reader-toolbar {
    position: sticky;
    inset-block-start: var(--header-h);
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

  .back-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 36px;
    padding: 4px 10px 4px 4px;
    border-radius: var(--radius-pill);
    font-size: 15px;
    font-weight: 600;
    color: var(--accent);
  }

  .back-btn:hover {
    background-color: var(--accent-soft);
  }

  .reader-actions {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .tool-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-width: 34px;
    height: 34px;
    padding-inline: 6px;
    border-radius: var(--radius-pill);
    color: var(--text-3);
  }

  .tool-btn:hover {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .tool-btn.is-on {
    color: var(--accent);
    background-color: var(--accent-soft);
  }

  .unread-pill-btn {
    padding-inline: 10px;
    font-size: 13.5px;
    font-weight: 550;
  }

  /* Mobile: floating Liquid Glass Back circle + Action capsule (mirroring Build 804) */
  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .reader-toolbar {
      position: fixed;
      inset-block-start: max(10px, calc(env(safe-area-inset-top, 0px) + 4px));
      inset-inline: 14px;
      z-index: 48;
      padding: 0;
      margin: 0;
      background-color: transparent;
      border: none;
      pointer-events: none;
      transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s ease;
    }

    .reader-toolbar.is-tucked {
      transform: translate3d(0, calc(-100% - env(safe-area-inset-top, 0px) - 24px), 0);
      opacity: 0;
    }

    .back-btn,
    .reader-actions {
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      height: 42px;
      border-radius: 9999px;
      background-color: var(--reader-pill-bg);
      border: 0.5px solid var(--reader-pill-border);
      box-shadow: var(--reader-pill-shadow);
      -webkit-backdrop-filter: blur(20px) saturate(180%);
      backdrop-filter: blur(20px) saturate(180%);
      -webkit-transform: translate3d(0, 0, 0);
      transform: translate3d(0, 0, 0);
      will-change: transform, backdrop-filter;
      color: var(--glass-btn-color);
    }

    .back-btn {
      width: 42px;
      padding: 0;
      justify-content: center;
      color: var(--glass-btn-color);
    }

    .back-btn:hover {
      background-color: var(--reader-pill-bg);
    }

    .back-btn:active {
      background-color: var(--glass-tap-bg);
      transform: scale(0.95);
    }

    .back-label,
    .tool-label {
      display: none;
    }

    .reader-actions {
      padding: 3px;
      gap: 3px;
    }

    .tool-btn,
    .unread-pill-btn {
      width: 35px;
      min-width: 35px;
      height: 35px;
      padding: 0;
      color: inherit;
    }

    .tool-btn:hover {
      background-color: transparent;
      color: inherit;
    }

    .tool-btn.is-on {
      color: var(--reader-btn-on-color);
      background-color: var(--reader-btn-on-bg);
    }

    .tool-btn:active {
      background-color: var(--glass-tap-bg);
      transform: scale(0.95);
    }

    .reader-article {
      padding-inline: 16px;
      padding-block-start: calc(58px + env(safe-area-inset-top, 0px));
    }
  }

  .reader-article {
    max-width: 680px;
    width: 100%;
    margin-inline: auto;
    padding-block-end: 48px;
    overflow-x: clip;
  }

  .reader-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    font-size: calc(13.5px * var(--app-zoom, 1));
    color: var(--text-3);
    margin-block-end: 10px;
  }

  @media (max-resolution: 1.25dppx) {
    .reader-meta {
      font-size: round(nearest, calc(13.5px * var(--app-zoom, 1)), 1px);
    }
  }

  .meta-icon {
    width: 16px;
    height: 16px;
    border-radius: 3px;
    object-fit: cover;
  }

  .reader-meta.is-social-meta {
    padding-block-end: 10px;
    margin-block-end: 12px;
    border-block-end: 1px solid var(--reader-divider);
  }

  .meta-source {
    font-weight: 600;
    color: var(--text-2);
  }

  .reader-title {
    font-family: var(--font-reading);
    font-size: calc(24px * var(--title-scale, 1) * var(--app-zoom, 1));
    line-height: 1.28;
    font-weight: 550;
    color: var(--text-1);
    padding-block-end: 12px;
    margin-block-end: 14px;
    border-block-end: 1px solid var(--reader-divider);
    text-wrap: balance;
    overflow-wrap: break-word;
  }

  @media (max-resolution: 1.25dppx) {
    .reader-title {
      font-size: round(nearest, calc(24px * var(--title-scale, 1) * var(--app-zoom, 1)), 1px);
    }
  }

  @media (min-resolution: 1.5dppx) {
    .reader-title {
      letter-spacing: -0.018em;
    }
  }

  .reader-body-surface {
    padding: 0;
    margin: 0;
    background: transparent;
    border-radius: 0;
    min-width: 0;
    max-width: 100%;
  }

  @media (hover: hover) and (pointer: fine) {
    .reader-title a:hover {
      color: var(--link);
    }
  }

  .extract-note {
    font-size: 14px;
    color: var(--text-3);
    margin-block-end: 14px;
  }

  .lead-figure {
    margin: 0 0 22px;
    max-width: 100%;
  }

  .lead-img {
    width: 100%;
    max-height: 440px;
    object-fit: cover;
    border-radius: var(--radius-md);
    background-color: var(--bg-elevated);
  }

  .reader-prose {
    font-family: var(--font-reading);
    font-size: calc(17px * var(--text-scale, 1) * var(--app-zoom, 1));
    line-height: 1.62;
    color: var(--text-reader-body);
    hanging-punctuation: first last;
    max-width: 100%;
    overflow-x: clip;
    overflow-wrap: anywhere;
  }

  @media (max-resolution: 1.25dppx) {
    .reader-prose {
      font-size: round(nearest, calc(17px * var(--text-scale, 1) * var(--app-zoom, 1)), 1px);
    }
  }

  .reader-prose :global(p) {
    margin-block-end: 1.05em;
  }

  .reader-prose :global(h1),
  .reader-prose :global(h2),
  .reader-prose :global(h3),
  .reader-prose :global(h4) {
    color: var(--text-1);
    font-weight: 600;
    line-height: 1.3;
    margin-block: 1.35em 0.55em;
  }

  .reader-prose :global(h1) {
    font-size: 1.28em;
  }

  .reader-prose :global(h2) {
    font-size: 1.18em;
  }

  .reader-prose :global(h3) {
    font-size: 1.08em;
  }

  .reader-prose :global(a) {
    color: var(--link);
    text-decoration: none;
    transition: opacity 140ms ease;
  }

  .reader-prose :global(a:hover) {
    opacity: 0.8;
  }

  .reader-prose :global(blockquote) {
    margin: 1.25em 0;
    padding: 12px 16px;
    border-inline-start: 3px solid var(--accent);
    border-radius: 0 10px 10px 0;
    background-color: var(--card-surface);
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

  .reader-prose :global(img),
  .reader-prose :global(video),
  .reader-prose :global(picture),
  .reader-prose :global(svg) {
    max-width: 100%;
    height: auto;
  }

  .reader-prose :global(audio),
  .reader-prose :global(iframe) {
    max-width: 100%;
  }

  .reader-prose :global(img) {
    border-radius: var(--radius-sm);
    margin-block: 14px;
    cursor: zoom-in;
  }

  .reader-prose :global(figure) {
    margin: 16px 0;
    max-width: 100%;
  }

  .reader-prose :global(figcaption) {
    font-size: 0.85em;
    color: var(--text-3);
    margin-block-start: 6px;
  }

  .reader-prose :global(pre) {
    max-width: 100%;
    overflow-x: auto;
    touch-action: pan-x pan-y;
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

  .reader-prose :global(table) {
    display: block;
    width: 100%;
    max-width: 100%;
    overflow-x: auto;
    touch-action: pan-x pan-y;
    border-collapse: collapse;
  }

  .reader-footer-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    margin-block-start: 22px;
    padding-block-start: 18px;
    border-block-start: 1px solid var(--reader-divider);
  }

  .footer-back-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    padding: 0 14px 0 11px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--ghost-border);
    background-color: var(--ghost-bg);
    color: var(--text-2);
    font-size: 15px;
    font-weight: 550;
    transition: color 140ms ease, background-color 140ms ease, border-color 140ms ease;
  }

  .footer-back-btn:hover {
    color: var(--text-1);
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
  }

  .open-original-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    padding-inline: 14px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--ghost-border);
    background-color: var(--ghost-bg);
    color: var(--text-2);
    font-size: 15px;
    font-weight: 500;
    transition: color 140ms ease, background-color 140ms ease, border-color 140ms ease;
  }

  .open-original-btn:hover {
    color: var(--text-1);
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .footer-back-btn,
    .open-original-btn {
      height: 42px;
    }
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
