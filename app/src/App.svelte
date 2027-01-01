<script lang="ts">
  import { onMount } from 'svelte';
  import AddFeedDialog from './components/AddFeedDialog.svelte';
  import AddPodcastDialog from './components/AddPodcastDialog.svelte';
  import AudioHubView from './components/AudioHubView.svelte';
  import AudioMiniPlayer from './components/AudioMiniPlayer.svelte';
  import Icon from './components/Icon.svelte';
  import MobileTabBar from './components/MobileTabBar.svelte';
  import ReaderView from './components/ReaderView.svelte';
  import SearchSheet from './components/SearchSheet.svelte';
  import SettingsDialog from './components/SettingsDialog.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import SignInDialog from './components/SignInDialog.svelte';
  import StoryPreviewCard from './components/StoryPreviewCard.svelte';
  import UndoToast from './components/UndoToast.svelte';
  import { formatRelativeTime, formatTodayHeading, resolveFaviconUrl } from './lib/sanitize';
  import { alignNextAfterRemoval, getScrollAnchorContext } from './lib/scrollAnchor';
  import { appStore } from './state/app.svelte';
  import { audioStore } from './state/audio.svelte';
  import { applyTheme, isDesktopDevice } from './storage/boot';
  import type { Feed, PodcastShow } from './types';

  let showJumpTop = $state(false);
  let ptrPull = $state(0);
  let ptrRefreshing = $state(false);
  let ptrStartedAt = 0;
  let jumpBarEl = $state<HTMLElement | null>(null);
  let jumpCanLeft = $state(false);
  let jumpCanRight = $state(false);
  let jumpHoldUntil = 0;

  const activeJumpId = $derived(
    appStore.activeJumpSection &&
      appStore.todaySections.some((s) => s.id === appStore.activeJumpSection)
      ? appStore.activeJumpSection
      : (appStore.todaySections[0]?.id ?? null),
  );

  const heading = $derived(
    appStore.mobileTab === 'library'
      ? 'Library'
      : appStore.activeView === 'today'
        ? formatTodayHeading()
        : appStore.activeTitle,
  );

  const statusText = $derived.by(() => {
    if (appStore.syncStatus === 'syncing') return 'Syncing…';
    if (appStore.syncStatus === 'error') return 'Sync issue';
    if (appStore.mobileTab === 'library') {
      return `${appStore.feeds.length} feeds · ${appStore.podcastShows.length} podcasts`;
    }
    switch (appStore.activeView) {
      case 'today': {
        if (appStore.unreadCount === 0) return 'All caught up';
        const ago = appStore.lastSyncedAt ? formatRelativeTime(appStore.lastSyncedAt) : '';
        return ago ? `${appStore.unreadCount} unread · Updated ${ago === 'now' ? 'just now' : `${ago} ago`}` : `${appStore.unreadCount} unread`;
      }
      case 'folder':
      case 'feed':
        return `${appStore.visibleStories.length} unread`;
      case 'read-later':
      case 'saved':
      case 'history':
        return `${appStore.visibleStories.length} item${appStore.visibleStories.length === 1 ? '' : 's'}`;
      case 'listen-later':
        return `${appStore.unplayedVoiceCount} unplayed`;
      case 'podcasts':
        return `${appStore.unplayedPodcastCount} unplayed`;
    }
  });

  $effect(() => {
    const count = appStore.unreadCount;
    document.title = count > 0 ? `(${count}) Brief` : 'Brief';
  });

  function updateJumpNav(): void {
    const bar = jumpBarEl;
    if (!bar) {
      jumpCanLeft = false;
      jumpCanRight = false;
      return;
    }
    const maxScroll = Math.max(0, bar.scrollWidth - bar.clientWidth);
    jumpCanLeft = maxScroll > 6 && bar.scrollLeft > 8;
    jumpCanRight = maxScroll > 6 && bar.scrollLeft < maxScroll - 8;
  }

  function centerJumpPill(pill: HTMLElement | null, instant = false): void {
    const bar = jumpBarEl;
    if (!bar || !pill) return;
    const maxLeft = Math.max(0, bar.scrollWidth - bar.clientWidth);
    const bRect = bar.getBoundingClientRect();
    const pRect = pill.getBoundingClientRect();
    const pillLeft = pRect.left - bRect.left + bar.scrollLeft;
    const targetLeft = Math.max(
      0,
      Math.min(maxLeft, pillLeft - bar.clientWidth / 2 + pill.offsetWidth / 2),
    );
    bar.scrollTo({ left: targetLeft, behavior: instant ? 'auto' : 'smooth' });
    setTimeout(updateJumpNav, 320);
  }

  function centerJumpPillById(id: string | null, instant = false): void {
    if (!id || !jumpBarEl) return;
    const pill = jumpBarEl.querySelector<HTMLElement>(`[data-jump-id="${CSS.escape(id)}"]`);
    centerJumpPill(pill, instant);
  }

  function nudgeJumpBar(delta: number): void {
    if (!jumpBarEl) return;
    jumpBarEl.scrollBy({ left: delta, behavior: 'smooth' });
    setTimeout(updateJumpNav, 320);
  }

  function handleJumpWheel(event: WheelEvent): void {
    const bar = jumpBarEl;
    if (!bar || bar.scrollWidth <= bar.clientWidth) return;
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      event.preventDefault();
      bar.scrollLeft += event.deltaY;
      updateJumpNav();
    }
  }

  $effect(() => {
    const bar = jumpBarEl;
    void appStore.todaySections.length;
    if (!bar) {
      jumpCanLeft = false;
      jumpCanRight = false;
      return;
    }
    const ro = new ResizeObserver(() => updateJumpNav());
    ro.observe(bar);
    bar.addEventListener('wheel', handleJumpWheel, { passive: false });
    const raf = requestAnimationFrame(() => updateJumpNav());
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      bar.removeEventListener('wheel', handleJumpWheel);
    };
  });

  function scrollToSection(id: string, pillEl?: HTMLElement | null): void {
    appStore.activeJumpSection = id;
    jumpHoldUntil = Date.now() + 1400;
    const pill =
      pillEl ?? jumpBarEl?.querySelector<HTMLElement>(`[data-jump-id="${CSS.escape(id)}"]`) ?? null;
    centerJumpPill(pill);

    const target = document.getElementById(`sec-${id}`);
    if (!target) return;

    // Scroll the vertical container directly instead of scrollIntoView so WebKit does not cancel the horizontal pill slide.
    if (isDesktopDevice()) {
      const headerH = document.querySelector('.top-header')?.getBoundingClientRect().height || 64;
      const top = Math.max(0, window.scrollY + target.getBoundingClientRect().top - headerH - 16);
      window.scrollTo({ top, behavior: 'smooth' });
    } else {
      const scroller = document.querySelector<HTMLElement>('.content-scroll');
      if (scroller) {
        const top = Math.max(
          0,
          scroller.scrollTop +
            target.getBoundingClientRect().top -
            scroller.getBoundingClientRect().top -
            12,
        );
        scroller.scrollTo({ top, behavior: 'smooth' });
      }
    }
  }

  $effect(() => {
    if (!ptrRefreshing) return;
    if (appStore.syncStatus === 'syncing') return;
    const wait = Math.max(0, 500 - (Date.now() - ptrStartedAt));
    const timer = setTimeout(() => {
      ptrRefreshing = false;
      ptrPull = 0;
    }, wait);
    return () => clearTimeout(timer);
  });

  function handleHeaderRefresh(): void {
    if (appStore.activeView === 'podcasts') {
      void appStore.refreshPodcasts(true);
    } else {
      void appStore.refresh();
    }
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
    appStore.selectedPodcastId = showId;
    appStore.setView('podcasts');
  }

  function scrollToTop(): void {
    if (appStore.activeView === 'today' && appStore.todaySections[0]) {
      const firstId = appStore.todaySections[0].id;
      appStore.activeJumpSection = firstId;
      jumpHoldUntil = Date.now() + 1200;
      centerJumpPillById(firstId);
    }
    if (isDesktopDevice()) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    document.querySelector<HTMLElement>('.content-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  onMount(() => {
    void appStore.init();

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSchemeChange = () => {
      if (appStore.theme === 'system') applyTheme('system');
    };
    mq.addEventListener('change', onSchemeChange);

    const scroller = document.querySelector<HTMLElement>('.content-scroll');
    const updateJumpTop = () => {
      const isDesk = isDesktopDevice();
      const y = isDesk
        ? window.scrollY || document.documentElement.scrollTop || 0
        : scroller?.scrollTop ?? 0;
      if (y > 360) showJumpTop = true;
      else if (y <= 240) showJumpTop = false;

      if (appStore.activeView === 'today' && appStore.todaySections.length > 1 && Date.now() > jumpHoldUntil) {
        let nextId: string | null = null;
        if (y < 40) {
          nextId = appStore.todaySections[0]?.id ?? null;
        } else {
          const threshold = isDesk
            ? (document.querySelector('.top-header')?.getBoundingClientRect().height || 64) + 76
            : (scroller?.getBoundingClientRect().top ?? 0) + 120;
          const sections = document.querySelectorAll<HTMLElement>('.cat-section[id^="sec-"]');
          for (const sec of sections) {
            if (sec.getBoundingClientRect().top <= threshold) {
              nextId = sec.id.slice(4);
            }
          }
          if (!nextId) nextId = appStore.todaySections[0]?.id ?? null;
        }
        if (nextId && nextId !== activeJumpId) {
          appStore.activeJumpSection = nextId;
          centerJumpPillById(nextId);
        }
      }
    };
    window.addEventListener('scroll', updateJumpTop, { passive: true });
    scroller?.addEventListener('scroll', updateJumpTop, { passive: true });

    let ptrStartX = 0;
    let ptrStartY = 0;
    let ptrActive = false;
    const onPtrStart = (e: TouchEvent) => {
      if (
        isDesktopDevice() ||
        appStore.activeStory ||
        appStore.mobileTab === 'library' ||
        appStore.searchOpen ||
        ptrRefreshing ||
        appStore.syncStatus === 'syncing' ||
        e.touches.length !== 1 ||
        !scroller ||
        scroller.scrollTop > 1 ||
        (e.target as HTMLElement | null)?.closest('.jump-bar')
      ) {
        ptrActive = false;
        return;
      }
      ptrStartX = e.touches[0].clientX;
      ptrStartY = e.touches[0].clientY;
      ptrActive = true;
    };
    const onPtrMove = (e: TouchEvent) => {
      if (!ptrActive || !scroller || e.touches.length !== 1) return;
      if (scroller.scrollTop > 1) {
        ptrActive = false;
        ptrPull = 0;
        return;
      }
      const dx = e.touches[0].clientX - ptrStartX;
      const dy = e.touches[0].clientY - ptrStartY;
      if (Math.abs(dx) > Math.abs(dy) * 1.2) {
        ptrActive = false;
        ptrPull = 0;
        return;
      }
      if (dy > 10) {
        ptrPull = Math.min(90, Math.round((dy - 10) * 0.55));
      } else {
        ptrPull = 0;
      }
    };
    const onPtrEnd = () => {
      if (!ptrActive) return;
      ptrActive = false;
      if (ptrPull >= 54) {
        ptrRefreshing = true;
        ptrStartedAt = Date.now();
        ptrPull = 44;
        handleHeaderRefresh();
      } else {
        ptrPull = 0;
      }
    };
    scroller?.addEventListener('touchstart', onPtrStart, { passive: true });
    scroller?.addEventListener('touchmove', onPtrMove, { passive: true });
    scroller?.addEventListener('touchend', onPtrEnd, { passive: true });
    scroller?.addEventListener('touchcancel', onPtrEnd, { passive: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const hasOpenDialog = Boolean(document.querySelector('dialog[open]'));
      if (event.key === '[') {
        event.preventDefault();
        appStore.toggleSidebar();
      } else if (event.key === '/' && !appStore.searchOpen) {
        event.preventDefault();
        appStore.openSearch();
      } else if (event.key === 'Escape' && appStore.activeStory) {
        appStore.closeStory();
      } else if (event.key === 'r' && appStore.activeStory) {
        event.preventDefault();
        void appStore.toggleStoryRead(appStore.activeStory);
      } else if (
        (event.key === 'j' || event.key === 'ArrowRight') &&
        appStore.activeStory &&
        !hasOpenDialog
      ) {
        if (appStore.navigateReader(1)) event.preventDefault();
      } else if (
        (event.key === 'k' || event.key === 'ArrowLeft') &&
        appStore.activeStory &&
        !hasOpenDialog
      ) {
        if (appStore.navigateReader(-1)) event.preventDefault();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const onVisibilityChange = () => {
      if (!document.hidden) appStore.handleAppResume('visible');
    };
    const onPageShow = () => appStore.handleAppResume('visible');
    const onWindowFocus = () => appStore.handleAppResume('visible');
    const onOnline = () => appStore.handleAppResume('online');
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('online', onOnline);

    return () => {
      mq.removeEventListener('change', onSchemeChange);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('scroll', updateJumpTop);
      scroller?.removeEventListener('scroll', updateJumpTop);
      scroller?.removeEventListener('touchstart', onPtrStart);
      scroller?.removeEventListener('touchmove', onPtrMove);
      scroller?.removeEventListener('touchend', onPtrEnd);
      scroller?.removeEventListener('touchcancel', onPtrEnd);
      appStore.destroy();
    };
  });
</script>

<div class={['shell', appStore.sidebarCollapsed && 'sidebar-is-collapsed']}>
  <Sidebar />

  <div class={['main-pane', appStore.activeStory && 'is-reading']}>
    <header class="top-header">
      <div class="header-inner">
        <div class="header-titles">
          <img src="/favicon.svg" alt="" class="mobile-brand-logo" width="36" height="36" />
          <div class="title-stack">
            <h1
              class={[
                'header-title',
                appStore.activeView === 'today' && appStore.mobileTab !== 'library' && 'is-masthead',
              ]}
            >
              {heading}
            </h1>
            {#if statusText}
              <p class="header-meta">{statusText}</p>
            {/if}
          </div>
        </div>

        <div class="header-actions">
          <button
            type="button"
            class="header-btn desk-only"
            onclick={() => appStore.openSearch()}
            aria-label="Search"
            title="Search (/)"
          >
            <Icon name="search" size={18} />
          </button>
          <button
            type="button"
            class="header-btn mob-only"
            onclick={handleHeaderRefresh}
            disabled={appStore.syncStatus === 'syncing' || !appStore.user}
            aria-label="Refresh"
            title="Refresh"
          >
            <span class={[appStore.syncStatus === 'syncing' && 'spinning']}>
              <Icon name="refresh" size={18} />
            </span>
          </button>
          <button
            type="button"
            class="header-btn mob-only"
            onclick={() => appStore.openSettings()}
            aria-label="Settings"
            title="Settings"
          >
            <Icon name="settings" size={18} />
          </button>
        </div>
      </div>
    </header>

    <main class="content-scroll">
      <div class={['content-inner', audioStore.track && !audioStore.minimized && 'has-player']}>
        {#if !appStore.activeStory && appStore.mobileTab !== 'library'}
          <div
            class={['ptr-bar', (ptrPull > 0 || ptrRefreshing) && 'is-visible', ptrPull >= 54 && 'is-ready', ptrRefreshing && 'is-loading']}
            style:height={`${ptrPull}px`}
            aria-hidden={!ptrRefreshing}
          >
            <span class="ptr-spinner" aria-hidden="true"></span>
            <span class="ptr-label">
              {ptrRefreshing ? 'Refreshing…' : ptrPull >= 54 ? 'Release to refresh' : 'Pull to refresh'}
            </span>
          </div>
        {/if}
        {#if appStore.errorMessage && !appStore.activeStory}
          <p class="error-banner" role="alert">{appStore.errorMessage}</p>
        {/if}

        {#if appStore.activeStory}
          <ReaderView story={appStore.activeStory} />
        {:else}
          {#if appStore.mobileTab === 'bookmarks'}
            <nav class="mobile-switcher" aria-label="Bookmarks views">
              <button
                type="button"
                class={['switch-btn', appStore.activeView === 'read-later' && 'active']}
                onclick={() => appStore.setView('read-later')}
              >
                Read Later
              </button>
              <button
                type="button"
                class={['switch-btn', appStore.activeView === 'saved' && 'active']}
                onclick={() => appStore.setView('saved')}
              >
                Saved
              </button>
              <button
                type="button"
                class={['switch-btn', appStore.activeView === 'history' && 'active']}
                onclick={() => appStore.setView('history')}
              >
                History
              </button>
            </nav>
          {:else if appStore.mobileTab === 'audio'}
            <div class="mobile-switcher-row">
              <nav class="mobile-switcher is-inline" aria-label="Audio views">
                <button
                  type="button"
                  class={['switch-btn', appStore.activeView === 'listen-later' && 'active']}
                  onclick={() => appStore.setView('listen-later')}
                >
                  Listen Later
                </button>
                <button
                  type="button"
                  class={['switch-btn', appStore.activeView === 'podcasts' && 'active']}
                  onclick={() => appStore.setView('podcasts')}
                >
                  Podcasts
                </button>
              </nav>
              <div class="switcher-actions">
                {#if (appStore.activeView === 'podcasts'
                  ? appStore.podcastEpisodes.some((e) => e.played)
                  : appStore.voiceQueueItems.some((v) => v.played))}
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
                  class={[
                    'ctrl-icon-btn',
                    !(appStore.activeView === 'listen-later' && appStore.voicePasteOpen) &&
                      'is-primary',
                  ]}
                  aria-label={appStore.activeView === 'podcasts'
                    ? 'Add podcast'
                    : appStore.voicePasteOpen
                      ? 'Cancel adding URL'
                      : 'Add URL'}
                  title={appStore.activeView === 'podcasts'
                    ? 'Add podcast'
                    : appStore.voicePasteOpen
                      ? 'Cancel'
                      : 'Add URL'}
                  onclick={() => {
                    if (appStore.activeView === 'podcasts') {
                      appStore.openAddPodcast();
                    } else {
                      appStore.voicePasteOpen = !appStore.voicePasteOpen;
                    }
                  }}
                >
                  <Icon
                    name={appStore.activeView === 'listen-later' && appStore.voicePasteOpen
                      ? 'x'
                      : 'plus'}
                    size={16}
                  />
                </button>
              </div>
            </div>
          {/if}

          {#if appStore.mobileTab === 'library'}
            <section class="mobile-library" aria-label="Library">
              <div class="lib-quick-actions">
                <button
                  type="button"
                  class="lib-action-pill is-primary"
                  aria-label="Add Feed"
                  onclick={() => appStore.openAddFeed()}
                >
                  <Icon name="plus" size={14} />
                  <span>Feed</span>
                </button>
                <button
                  type="button"
                  class="lib-action-pill"
                  aria-label="Add Podcast"
                  onclick={() => appStore.openAddPodcast()}
                >
                  <Icon name="plus" size={14} />
                  <Icon name="podcast" size={15} />
                  <span>Podcast</span>
                </button>
              </div>

              <h2 class="lib-heading">Following</h2>
              {#if appStore.folders.length === 0}
                <p class="empty-copy">No feeds yet. Tap + Feed to subscribe.</p>
              {:else}
                <ul class="lib-list">
                  {#each appStore.folders as folder (folder.name)}
                    <li class="lib-folder-item">
                      <div class="lib-folder-row">
                        <button
                          type="button"
                          class="lib-chevron"
                          aria-label={appStore.expandedFolders.has(folder.name)
                            ? `Collapse ${folder.name}`
                            : `Expand ${folder.name}`}
                          aria-expanded={appStore.expandedFolders.has(folder.name)}
                          onclick={() => appStore.toggleFolder(folder.name)}
                        >
                          <Icon
                            name={appStore.expandedFolders.has(folder.name)
                              ? 'chevron-down'
                              : 'chevron-right'}
                            size={16}
                          />
                        </button>
                        <button
                          type="button"
                          class="lib-folder-btn"
                          onclick={() => appStore.setView('folder', folder.name)}
                        >
                          <span>{folder.name}</span>
                          <span class="lib-count">{folder.unreadCount}</span>
                        </button>
                      </div>

                      {#if appStore.expandedFolders.has(folder.name)}
                        <ul class="lib-feeds">
                          {#each folder.feeds as feed (feed.url)}
                            <li class="lib-feed-row">
                              <button
                                type="button"
                                class="lib-feed-btn"
                                onclick={() => appStore.setView('feed', feed.url)}
                              >
                                {#if resolveFaviconUrl(feed.favicon, undefined, feed.url)}
                                  <img
                                    src={resolveFaviconUrl(feed.favicon, undefined, feed.url)}
                                    alt=""
                                    class="lib-favicon"
                                    loading="lazy"
                                    referrerpolicy="no-referrer"
                                  />
                                {:else}
                                  <Icon name="rss" size={14} />
                                {/if}
                                <span class="lib-feed-name">{feed.name}</span>
                                {#if (folder.feedUnreadCounts[feed.url] ?? 0) > 0}
                                  <span class="lib-count">{folder.feedUnreadCounts[feed.url]}</span>
                                {/if}
                              </button>
                              {#if appStore.supportsPreExtract(feed.url)}
                                <button
                                  type="button"
                                  class={[
                                    'lib-del-btn',
                                    'lib-prefetch-btn',
                                    feed.preExtract !== false ? 'is-on' : 'is-off',
                                  ]}
                                  aria-pressed={feed.preExtract !== false}
                                  aria-label={`Pre-fetch full text for ${feed.name}`}
                                  title={feed.preExtract !== false
                                    ? 'Pre-fetch full text: ON (0 ms open)'
                                    : 'Pre-fetch full text: OFF — click to enable'}
                                  onclick={() => void appStore.toggleFeedPreExtract(feed)}
                                >
                                  <Icon name="zap" size={14} filled={feed.preExtract !== false} />
                                </button>
                              {/if}
                              <button
                                type="button"
                                class="lib-del-btn"
                                aria-label={`Edit ${feed.name}`}
                                onclick={() => appStore.openEditFeed(feed)}
                              >
                                <Icon name="edit" size={14} />
                              </button>
                              <button
                                type="button"
                                class="lib-del-btn"
                                aria-label={`Remove ${feed.name}`}
                                onclick={() => confirmDeleteFeed(feed)}
                              >
                                <Icon name="trash" size={14} />
                              </button>
                            </li>
                          {/each}
                        </ul>
                      {/if}
                    </li>
                  {/each}
                </ul>
              {/if}

              <h2 class="lib-heading lib-heading-gap">Podcasts</h2>
              {#if appStore.podcastShows.length === 0}
                <p class="empty-copy">No podcasts subscribed yet.</p>
              {:else}
                <ul class="lib-list">
                  {#each appStore.podcastShows as show (show.id)}
                    <li class="lib-feed-row">
                      <button
                        type="button"
                        class="lib-feed-btn"
                        onclick={() => openPodcastShow(show.id)}
                      >
                        <Icon name="podcast" size={16} />
                        <span class="lib-feed-name">{show.title}</span>
                        {#if appStore.unplayedCountForShow(show.id) > 0}
                          <span class="lib-count">{appStore.unplayedCountForShow(show.id)}</span>
                        {/if}
                      </button>
                      <select
                        class="lib-intro-select"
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
                        class="lib-del-btn"
                        aria-label={`Unsubscribe from ${show.title}`}
                        onclick={() => confirmUnsubscribePodcast(show)}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </li>
                  {/each}
                </ul>
              {/if}
            </section>
          {:else if appStore.isAudioView}
            <AudioHubView />
          {:else if appStore.visibleStories.length === 0}
            <section class="empty-state" aria-label="All caught up">
              <h2 class="empty-title">
                {appStore.syncStatus === 'syncing'
                  ? 'Checking for stories…'
                  : appStore.isDurableView
                    ? `No ${appStore.activeTitle} items yet`
                    : 'All caught up'}
              </h2>
              <p class="empty-copy">
                {appStore.syncStatus === 'syncing'
                  ? 'Pulling your latest synced items.'
                  : appStore.isDurableView
                    ? 'Items synced from Today or added here will appear automatically.'
                    : 'No unread stories in this view.'}
              </p>
            </section>
          {:else if appStore.activeView === 'today'}
            {#if appStore.todaySections.length >= 3}
              <div class="jump-wrap">
                {#if jumpCanLeft}
                  <button
                    type="button"
                    class="jump-nav-btn jump-nav-left"
                    aria-label="Scroll categories left"
                    onclick={() => nudgeJumpBar(-240)}
                  >
                    <Icon name="chevron-left" size={14} />
                  </button>
                {/if}
                <nav
                  class="jump-bar"
                  aria-label="Jump to folder"
                  bind:this={jumpBarEl}
                  onscroll={updateJumpNav}
                >
                  {#each appStore.todaySections as sec (sec.id)}
                    <button
                      type="button"
                      data-jump-id={sec.id}
                      class={['jump-pill', activeJumpId === sec.id && 'is-active']}
                      aria-current={activeJumpId === sec.id ? 'true' : undefined}
                      onclick={(e) => scrollToSection(sec.id, e.currentTarget as HTMLElement)}
                    >
                      <span>{sec.name}</span>
                      <span class="jump-count">{sec.stories.length}</span>
                    </button>
                  {/each}
                </nav>
                {#if jumpCanRight}
                  <button
                    type="button"
                    class="jump-nav-btn jump-nav-right"
                    aria-label="Scroll categories right"
                    onclick={() => nudgeJumpBar(240)}
                  >
                    <Icon name="chevron-right" size={14} />
                  </button>
                {/if}
              </div>
            {/if}

            <div class="today-sections">
              {#each appStore.todaySections as sec, secIdx (sec.id)}
                <section id={`sec-${sec.id}`} class="cat-section">
                  <header class="cat-header">
                    <h2 class="cat-title">{sec.name}</h2>
                    <span class="cat-count">{sec.stories.length}</span>
                    <span class="cat-rule" aria-hidden="true"></span>
                  </header>

                  <div class="story-stream">
                    {#each sec.stories as story, idx (story.link)}
                      <StoryPreviewCard
                        {story}
                        favicon={appStore.getFavicon(story)}
                        lead={secIdx === 0 && idx === 0}
                        durable={false}
                      />
                    {/each}
                  </div>

                  <div class="cat-end">
                    <button
                      type="button"
                      class="mark-section-btn"
                      onclick={(e) => {
                        const section = (e.currentTarget as HTMLElement).closest<HTMLElement>('.cat-section');
                        const ctx = getScrollAnchorContext();
                        const shouldAlign = Boolean(
                          section && section.getBoundingClientRect().top < ctx.visibleTop - 1,
                        );
                        const nextSection = shouldAlign
                          ? (section?.nextElementSibling as HTMLElement | null)
                          : null;
                        void appStore.markManyRead(
                          sec.stories,
                          `Marked ${sec.name} read`,
                        );
                        if (shouldAlign && nextSection) {
                          void alignNextAfterRemoval(nextSection, ctx);
                        }
                      }}
                    >
                      <Icon name="check" size={14} />
                      <span>Mark {sec.stories.length} read</span>
                    </button>
                  </div>
                </section>
              {/each}
            </div>

            <div class="today-footer">
              <button
                type="button"
                class="mark-all-btn"
                onclick={() => void appStore.markManyRead(appStore.visibleStories, 'Marked all read')}
              >
                <Icon name="check" size={15} />
                <span>Mark All Read ({appStore.visibleStories.length})</span>
              </button>
            </div>
          {:else}
            <div class="story-stream">
              {#each appStore.visibleStories as story, idx (story.link)}
                <StoryPreviewCard
                  {story}
                  favicon={appStore.getFavicon(story)}
                  lead={idx === 0}
                  durable={appStore.isDurableView}
                />
              {/each}
            </div>

            {#if !appStore.isDurableView && appStore.visibleStories.length > 0}
              <div class="today-footer">
                <button
                  type="button"
                  class="mark-all-btn"
                  onclick={() =>
                    void appStore.markManyRead(
                      appStore.visibleStories,
                      `Marked ${appStore.visibleStories.length} read`,
                    )}
                >
                  <Icon name="check" size={15} />
                  <span>Mark {appStore.visibleStories.length} read</span>
                </button>
              </div>
            {/if}
          {/if}
        {/if}
      </div>
    </main>
  </div>
</div>

<AudioMiniPlayer />
<UndoToast />
<button
  type="button"
  class={[
    'jump-top-btn',
    showJumpTop && !appStore.searchOpen && 'is-on',
    audioStore.track && !audioStore.minimized && 'has-player',
    audioStore.track && audioStore.minimized && 'has-mini-pill',
  ]}
  aria-label="Back to top"
  title="Back to top"
  onclick={scrollToTop}
>
  <Icon name="chevron-up" size={18} />
</button>
<MobileTabBar />
<SearchSheet />
<AddFeedDialog />
<AddPodcastDialog />
<SettingsDialog />
<SignInDialog />

<style>
  .shell {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    height: 100%;
    min-height: 0;
    width: 100%;
    overflow: hidden;
    background-color: var(--bg-canvas);
  }

  @media (min-width: 901px), (hover: hover) and (pointer: fine) {
    .shell {
      position: relative;
      grid-template-columns: var(--sidebar-w) minmax(0, var(--content-max-w));
      grid-template-rows: auto;
      justify-content: center;
      height: auto;
      min-height: 100vh;
      overflow: visible;
    }

    .shell.sidebar-is-collapsed {
      grid-template-columns: var(--sidebar-rail-w) minmax(0, var(--content-max-w));
    }

    .shell::before {
      content: '';
      position: fixed;
      inset-inline: 0;
      inset-block-start: calc(var(--header-h) - 1px);
      height: 1px;
      background-color: var(--header-divider);
      pointer-events: none;
      z-index: 26;
    }
  }

  .main-pane {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    background-color: var(--bg-canvas);
  }

  .top-header {
    height: var(--header-h);
    border-block-end: 1px solid var(--header-divider);
    background-color: var(--bg-canvas);
    flex-shrink: 0;
    padding-block-start: env(safe-area-inset-top, 0px);
  }

  .header-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    height: 100%;
    max-width: var(--content-max-w);
    margin-inline: auto;
    padding-inline: 14px;
  }

  .header-titles {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .title-stack {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .mobile-brand-logo {
    display: none;
    width: 36px;
    height: 36px;
    flex-shrink: 0;
  }

  .header-title {
    font-size: calc(27px * var(--app-zoom, 1));
    font-weight: 700;
    line-height: 1.12;
    letter-spacing: -0.025em;
    color: var(--text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (max-resolution: 1.25dppx) {
    .header-title {
      font-size: round(nearest, calc(27px * var(--app-zoom, 1)), 1px);
    }

    .header-meta {
      font-size: round(nearest, calc(13px * var(--app-zoom, 1)), 1px);
    }
  }

  .header-meta {
    margin-block-start: 3px;
    font-size: calc(13px * var(--app-zoom, 1));
    line-height: 1.2;
    color: var(--text-3);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .header-actions {
    display: flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
  }

  .header-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    border-radius: var(--radius-pill);
    color: var(--text-2);
  }

  .header-btn:hover:not(:disabled) {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .header-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .content-scroll {
    flex: 1 1 0;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    touch-action: pan-y;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior-y: contain;
  }

  .content-inner {
    max-width: var(--content-max-w);
    margin-inline: auto;
    padding: 14px 14px 56px;
  }

  .content-inner.has-player {
    padding-block-end: 132px;
  }

  .ptr-bar {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    overflow: hidden;
    height: 0;
    opacity: 0;
    color: var(--text-3);
    font-size: 13.5px;
    font-weight: 550;
    pointer-events: none;
    transition: height 160ms ease, opacity 160ms ease, color 140ms ease;
  }

  .ptr-bar.is-visible {
    opacity: 1;
  }

  .ptr-bar.is-ready,
  .ptr-bar.is-loading {
    color: var(--accent);
  }

  .ptr-spinner {
    width: 15px;
    height: 15px;
    border-radius: 50%;
    border: 2px solid var(--border);
    border-top-color: currentColor;
    flex-shrink: 0;
  }

  .ptr-bar.is-loading .ptr-spinner {
    animation: ptr-spin 0.7s linear infinite;
  }

  @keyframes ptr-spin {
    to {
      transform: rotate(360deg);
    }
  }

  /* Today Jump Bar: non-sticky ghost pills with compact spacing, shown for 3+ folders */
  .jump-wrap {
    position: relative;
    z-index: 10;
    display: flex;
    align-items: center;
    width: 100%;
    min-width: 0;
  }

  .jump-bar {
    position: relative;
    display: flex;
    flex: 1 1 auto;
    min-width: 0;
    gap: 6px;
    overflow-x: auto;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-x pan-y;
    scroll-behavior: smooth;
    padding: 4px 14px 10px;
    background: transparent;
    width: 100%;
  }

  .jump-nav-btn {
    position: absolute;
    top: 50%;
    transform: translateY(calc(-50% - 3px));
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    border-radius: 9999px;
    border: 1px solid var(--ghost-border);
    background-color: var(--bg-canvas);
    color: var(--text-2);
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18);
    cursor: pointer;
    transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease;
  }

  .jump-nav-btn:hover {
    background-color: var(--bg-elevated);
    border-color: var(--ghost-hover-border);
    color: var(--text-1);
  }

  .jump-nav-left {
    inset-inline-start: 0;
  }

  .jump-nav-right {
    inset-inline-end: 0;
  }

  .jump-bar::-webkit-scrollbar {
    display: none;
  }

  .jump-pill {
    display: inline-flex;
    align-items: center;
    align-self: center;
    justify-content: center;
    gap: 5px;
    min-height: 32px;
    padding: 6px 12px;
    border-radius: 9999px;
    border: 1px solid var(--ghost-border);
    background-color: var(--ghost-bg);
    box-shadow: var(--ghost-shadow);
    color: var(--text-2);
    font-size: calc(15px * var(--app-zoom, 1));
    font-weight: 500;
    line-height: 1;
    white-space: nowrap;
    flex-shrink: 0;
    transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .jump-pill:not(.is-active):hover,
  .jump-pill:not(.is-active):active {
    color: var(--text-1);
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
    box-shadow: var(--ghost-hover-shadow);
  }

  .jump-pill.is-active {
    background-color: var(--ghost-active-bg);
    border-color: var(--ghost-active-border);
    box-shadow: var(--ghost-active-shadow);
    color: var(--text-1);
    font-weight: 600;
  }

  .jump-count {
    font-size: inherit;
    font-weight: 500;
    line-height: 1;
    color: var(--text-3);
    font-variant-numeric: tabular-nums;
    transition: color 0.15s ease;
  }

  .jump-pill.is-active .jump-count {
    color: var(--accent);
    font-weight: 600;
  }

  .today-sections {
    display: flex;
    flex-direction: column;
    gap: 24px;
  }

  .cat-section {
    scroll-margin-block-start: 24px;
  }

  @media (min-width: 901px), (hover: hover) and (pointer: fine) {
    .main-pane {
      height: auto;
      min-height: 100vh;
      overflow: visible;
    }

    .top-header {
      position: sticky;
      inset-block-start: 0;
      z-index: 25;
    }

    .header-inner {
      padding-inline: 28px 20px;
    }

    .content-scroll {
      flex: 1 0 auto;
      overflow: visible;
    }

    .content-inner {
      padding: 16px 14px 56px;
    }

    .jump-bar {
      padding: 0 14px 10px;
    }

    .jump-nav-btn {
      transform: translateY(calc(-50% - 5px));
    }

    .cat-section {
      scroll-margin-block-start: calc(var(--header-h) + 16px);
    }
  }

  .cat-header {
    display: flex;
    align-items: center;
    width: 100%;
    padding: 4px 14px 8px;
  }

  .cat-title {
    font-size: calc(20px * var(--app-zoom, 1));
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--text-1);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .cat-rule {
    flex: 1 1 auto;
    height: 1px;
    background-color: var(--cat-rule);
    margin-inline-start: 10px;
    min-width: 16px;
  }

  .cat-count {
    font-size: calc(13.5px * var(--app-zoom, 1));
    font-variant-numeric: tabular-nums;
    color: var(--text-3);
    margin-inline-start: 8px;
    flex-shrink: 0;
  }

  @media (max-resolution: 1.25dppx) {
    .cat-title {
      font-size: round(nearest, calc(20px * var(--app-zoom, 1)), 1px);
    }

    .cat-count {
      font-size: round(nearest, calc(13.5px * var(--app-zoom, 1)), 1px);
    }
  }

  .cat-end {
    display: flex;
    justify-content: flex-end;
    padding: 12px 14px 0;
  }

  .mark-section-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 8.5px 16px;
    border-radius: 9999px;
    border: 1px solid var(--ghost-border);
    background-color: var(--ghost-bg);
    box-shadow: var(--ghost-shadow);
    color: var(--text-3);
    font-size: calc(15px * var(--app-zoom, 1));
    font-weight: 500;
    line-height: 1;
    transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .mark-section-btn:hover {
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
    box-shadow: var(--ghost-hover-shadow);
    color: var(--text-1);
  }

  .today-footer {
    display: flex;
    justify-content: center;
    padding-block: 26px 8px;
  }

  .mark-all-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 10px 18px;
    border-radius: 9999px;
    border: 1px solid var(--ghost-border);
    background-color: var(--ghost-bg);
    box-shadow: var(--ghost-shadow);
    color: var(--text-2);
    font-size: calc(15px * var(--app-zoom, 1));
    font-weight: 500;
    line-height: 1;
    transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .mark-all-btn:hover {
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
    box-shadow: var(--ghost-hover-shadow);
    color: var(--text-1);
  }

  /* Borderless mobile sub-tab switcher mirroring Today */
  .mobile-switcher-row {
    display: none;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 4px 14px 10px;
    margin-block-end: 8px;
    border-block-end: 1px solid var(--hairline);
    background: transparent;
  }

  .mobile-switcher {
    display: none;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 4px 14px 10px;
    margin-block-end: 8px;
    border-block-end: 1px solid var(--hairline);
    background: transparent;
  }

  .mobile-switcher.is-inline {
    justify-content: flex-start;
    gap: 6px;
    padding: 0;
    margin: 0;
    border-block-end: none;
    min-width: 0;
  }

  .switcher-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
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

  .ctrl-icon-btn:hover:not(:disabled),
  .ctrl-icon-btn:active:not(:disabled) {
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
    box-shadow: var(--ghost-hover-shadow);
    color: var(--text-1);
  }

  .ctrl-icon-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .ctrl-icon-btn.is-accent {
    background-color: var(--ghost-bg);
    border-color: var(--ghost-border);
    color: var(--accent);
  }

  .ctrl-icon-btn.is-accent:hover:not(:disabled),
  .ctrl-icon-btn.is-accent:active:not(:disabled) {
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

  .ctrl-icon-btn.is-primary:hover:not(:disabled),
  .ctrl-icon-btn.is-primary:active:not(:disabled) {
    background-color: var(--btn-primary-hover-bg);
    border-color: transparent;
    color: #ffffff;
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .ctrl-icon-btn {
      position: relative;
    }

    .ctrl-icon-btn::before {
      content: '';
      position: absolute;
      inset: -5px;
    }
  }

  .switch-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 32px;
    padding: 6px 12px;
    border-radius: 9999px;
    border: 1px solid var(--ghost-border);
    background-color: var(--ghost-bg);
    box-shadow: var(--ghost-shadow);
    font-size: calc(15px * var(--app-zoom, 1));
    font-weight: 500;
    line-height: 1;
    color: var(--text-2);
    white-space: nowrap;
    flex-shrink: 0;
    transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .switch-btn:not(.active):hover,
  .switch-btn:not(.active):active {
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
    box-shadow: var(--ghost-hover-shadow);
    color: var(--text-1);
  }

  .switch-btn.active {
    background-color: var(--ghost-active-bg);
    border-color: var(--ghost-active-border);
    box-shadow: var(--ghost-active-shadow);
    color: var(--text-1);
    font-weight: 600;
  }

  @media (max-resolution: 1.25dppx) {
    .jump-pill,
    .switch-btn,
    .lib-action-pill {
      font-size: round(nearest, calc(15px * var(--app-zoom, 1)), 1px);
    }
  }

  @media (min-width: 901px), (hover: hover) and (pointer: fine) {
    .mob-only {
      display: none;
    }
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .desk-only {
      display: none;
    }

    .main-pane.is-reading .top-header {
      display: none;
    }

    .top-header {
      height: auto;
      min-height: 58px;
    }

    .header-inner {
      padding: 10px 7px 10px 14px;
      gap: 8px;
    }

    .header-btn {
      width: 32px;
      height: 32px;
    }

    .header-title,
    .header-title.is-masthead {
      font-size: clamp(20px, 5.9vw, 24px);
      letter-spacing: -0.025em;
    }

    .header-meta {
      font-size: clamp(12px, 3.4vw, 13.5px);
    }

    .mobile-brand-logo {
      display: block;
      width: 36px;
      height: 36px;
    }

    .mobile-switcher-row {
      display: flex;
    }

    .mobile-switcher {
      display: flex;
      margin-inline: 0;
    }

    .content-inner {
      padding: 12px 0 calc(92px + env(safe-area-inset-bottom, 0px));
    }

    .main-pane.is-reading .content-inner {
      padding: 0 0 calc(92px + env(safe-area-inset-bottom, 0px));
    }

    .jump-bar {
      padding: 4px 14px 10px;
    }

    .jump-nav-btn {
      display: none;
    }

    .cat-section {
      scroll-margin-block-start: calc(max(env(safe-area-inset-top, 0px), 24px) + 12px);
    }

    .cat-header {
      padding-inline: 14px;
    }

    .cat-end {
      padding-inline: 14px;
    }

    .mobile-library {
      padding-inline: 14px;
    }

    .content-inner.has-player {
      padding-block-end: calc(184px + env(safe-area-inset-bottom, 0px));
    }
  }

  .error-banner {
    margin: 8px 14px 12px;
    padding: 10px 14px;
    border-radius: var(--radius-sm);
    background-color: var(--danger-bg);
    color: var(--danger);
    font-size: 14.5px;
  }

  .story-stream {
    display: flex;
    flex-direction: column;
  }

  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 8px;
    min-height: 260px;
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
    max-width: 380px;
    line-height: 1.45;
  }

  .mobile-library {
    padding-block: 6px 18px;
  }

  .lib-quick-actions {
    display: flex;
    gap: 10px;
    margin-block-end: 18px;
  }

  .lib-action-pill {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 38px;
    padding: 0 14px;
    border: none;
    border-radius: var(--radius-pill);
    background-color: var(--btn-secondary-bg);
    box-shadow: none;
    color: var(--btn-secondary-fg);
    font-size: calc(15px * var(--app-zoom, 1));
    font-weight: 500;
    line-height: 1;
    white-space: nowrap;
    transition: background-color 0.15s ease, color 0.15s ease, opacity 0.15s ease;
  }

  .lib-action-pill :global(svg) {
    flex-shrink: 0;
  }

  .lib-action-pill:hover,
  .lib-action-pill:active {
    background-color: var(--btn-secondary-hover-bg);
    color: var(--text-1);
  }

  .lib-action-pill.is-primary {
    background-color: var(--btn-primary-bg);
    color: #ffffff;
    font-weight: 600;
  }

  .lib-action-pill.is-primary :global(svg) {
    color: #ffffff;
  }

  .lib-action-pill.is-primary:hover,
  .lib-action-pill.is-primary:active {
    background-color: var(--btn-primary-hover-bg);
    color: #ffffff;
  }

  .lib-heading {
    font-size: 13px;
    font-weight: 650;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--text-3);
    margin-block-end: 4px;
  }

  .lib-heading-gap {
    margin-block-start: 16px;
  }

  .lib-list {
    display: flex;
    flex-direction: column;
  }

  .lib-folder-item {
    border-block-end: none;
  }

  .lib-folder-row {
    display: flex;
    align-items: center;
    min-height: 36px;
  }

  .lib-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 32px;
    color: var(--text-3);
    flex-shrink: 0;
  }

  .lib-folder-btn {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 36px;
    padding-inline: 2px 6px;
    font-size: calc(17px * var(--app-zoom, 1));
    font-weight: 550;
    color: var(--text-1);
    text-align: start;
  }

  .lib-feeds {
    display: flex;
    flex-direction: column;
    padding-inline-start: 24px;
    padding-block-end: 2px;
  }

  .lib-feed-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
  }

  .lib-feed-btn {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    min-height: 32px;
    font-size: calc(16px * var(--app-zoom, 1));
    color: var(--text-2);
    text-align: start;
  }

  .lib-favicon {
    width: 1em;
    height: 1em;
    border-radius: 3px;
    object-fit: cover;
    flex-shrink: 0;
  }

  .lib-feed-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .lib-del-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-pill);
    color: var(--text-3);
    flex-shrink: 0;
  }

  .lib-del-btn:hover {
    background-color: var(--danger-bg);
    color: var(--danger);
  }

  .lib-prefetch-btn.is-on {
    color: var(--accent);
    background-color: var(--accent-soft);
  }

  .lib-prefetch-btn.is-off {
    color: var(--text-3);
    opacity: 0.55;
  }

  .lib-prefetch-btn:hover {
    background-color: var(--accent-soft);
    color: var(--accent);
    opacity: 1;
  }

  .lib-intro-select {
    min-height: 30px;
    padding: 2px 6px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border);
    background-color: var(--bg-elevated);
    color: var(--text-2);
    font-size: 13px;
    flex-shrink: 0;
  }

  .lib-count {
    font-size: 14px;
    font-variant-numeric: tabular-nums;
    color: var(--text-3);
  }

  .jump-top-btn {
    position: fixed;
    inset-inline-end: 24px;
    inset-block-end: 24px;
    z-index: 35;
    width: 40px;
    height: 40px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius-pill);
    background-color: var(--bg-elevated);
    border: 1px solid var(--border);
    color: var(--text-2);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);
    opacity: 0;
    pointer-events: none;
    transform: translate3d(0, 10px, 0);
    transition: opacity 180ms ease, transform 180ms ease, background-color 150ms ease, color 150ms ease;
  }

  .jump-top-btn.has-player {
    inset-block-end: 96px;
  }

  .jump-top-btn.has-mini-pill {
    inset-block-end: 74px;
  }

  .jump-top-btn.is-on {
    opacity: 1;
    pointer-events: auto;
    transform: translate3d(0, 0, 0);
  }

  .jump-top-btn:hover {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .jump-top-btn {
      inset-inline-end: 16px;
      inset-block-end: calc(max(12px, env(safe-area-inset-bottom, 0px)) + 60px);
      z-index: 45;
      background-color: var(--glass-pill-bg);
      border: 0.5px solid var(--glass-pill-border);
      box-shadow: var(--glass-pill-shadow);
      -webkit-backdrop-filter: var(--glass-pill-filter);
      backdrop-filter: var(--glass-pill-filter);
      color: var(--glass-btn-color);
    }

    .jump-top-btn.has-player {
      inset-block-end: calc(max(12px, env(safe-area-inset-bottom, 0px)) + 132px);
    }

    .jump-top-btn.has-mini-pill {
      inset-block-end: calc(max(12px, env(safe-area-inset-bottom, 0px)) + 60px);
    }
  }

  .spinning {
    display: inline-flex;
    animation: spin 0.9s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
