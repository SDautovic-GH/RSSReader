<script lang="ts">
  import { onMount } from 'svelte';
  import AudioHubView from './components/AudioHubView.svelte';
  import AudioMiniPlayer from './components/AudioMiniPlayer.svelte';
  import Icon from './components/Icon.svelte';
  import MobileTabBar from './components/MobileTabBar.svelte';
  import SettingsDialog from './components/SettingsDialog.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import SignInDialog from './components/SignInDialog.svelte';
  import StoryPreviewCard from './components/StoryPreviewCard.svelte';
  import UndoToast from './components/UndoToast.svelte';
  import { formatTodayHeading } from './lib/sanitize';
  import { appStore } from './state/app.svelte';
  import { audioStore } from './state/audio.svelte';
  import { applyTheme } from './storage/boot';

  const heading = $derived(
    appStore.activeView === 'today' ? formatTodayHeading() : appStore.activeTitle,
  );

  const statusText = $derived.by(() => {
    const account = appStore.user?.email ? ` · ${appStore.user.email}` : '';
    const base = `Brief${account} · ${appStore.feeds.length} feeds · ${appStore.unreadCount} unread`;
    if (appStore.syncStatus === 'syncing') return `${base} · Syncing…`;
    if (appStore.syncStatus === 'error') return `${base} · Error`;
    return base;
  });

  $effect(() => {
    const count = appStore.unreadCount;
    document.title = count > 0 ? `(${count}) Brief` : 'Brief';
  });

  onMount(() => {
    void appStore.init();

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSchemeChange = () => {
      if (appStore.theme === 'system') applyTheme('system');
    };
    mq.addEventListener('change', onSchemeChange);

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
      if (event.key === '[') {
        event.preventDefault();
        appStore.toggleSidebar();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      mq.removeEventListener('change', onSchemeChange);
      window.removeEventListener('keydown', onKeyDown);
      appStore.destroy();
    };
  });
</script>

<div class={['shell', appStore.sidebarCollapsed && 'sidebar-is-collapsed']}>
  <Sidebar />

  <div class="main-pane">
    <header class="top-header">
      <div class="header-inner">
        <div class="header-titles">
          <div class="title-row">
            <img src="/favicon.svg" alt="" class="mobile-brand-logo" width="24" height="24" />
            <h1 class="header-title">{heading}</h1>
          </div>
          <p class="header-meta">{statusText}</p>
        </div>

        <div class="header-actions">
          <button
            type="button"
            class="header-btn"
            onclick={() => appStore.refresh()}
            disabled={appStore.syncStatus === 'syncing' || !appStore.user}
            aria-label="Refresh stories"
            title="Refresh stories"
          >
            <span class={[appStore.syncStatus === 'syncing' && 'spinning']}>
              <Icon name="refresh" size={18} />
            </span>
          </button>
          <button
            type="button"
            class="header-btn"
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
      <div class={['content-inner', audioStore.track && 'has-player']}>
        {#if appStore.errorMessage}
          <p class="error-banner" role="alert">{appStore.errorMessage}</p>
        {/if}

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
          <nav class="mobile-switcher" aria-label="Audio views">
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
        {/if}

        {#if appStore.mobileTab === 'library'}
          <section class="mobile-library" aria-label="Following">
            <h2 class="lib-heading">Following</h2>
            {#if appStore.folders.length === 0}
              <p class="empty-copy">No feeds loaded yet.</p>
            {:else}
              <ul class="lib-list">
                {#each appStore.folders as folder (folder.name)}
                  <li>
                    <button
                      type="button"
                      class="lib-folder-btn"
                      onclick={() => appStore.setView('folder', folder.name)}
                    >
                      <span>{folder.name}</span>
                      <span class="lib-count">{folder.unreadCount}</span>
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
        {/if}
      </div>
    </main>
  </div>
</div>

<AudioMiniPlayer />
<UndoToast />
<MobileTabBar />
<SettingsDialog />
<SignInDialog />

<style>
  .shell {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    height: 100%;
    width: 100%;
    background-color: var(--bg-canvas);
  }

  @media (min-width: 901px), (hover: hover) and (pointer: fine) {
    .shell {
      position: relative;
      grid-template-columns: var(--sidebar-w) minmax(0, var(--content-max-w));
      justify-content: center;
    }

    .shell.sidebar-is-collapsed {
      grid-template-columns: var(--sidebar-rail-w) minmax(0, var(--content-max-w));
    }

    /* Full-bleed edge-to-edge header divider spanning 100vw even when columns are centered */
    .shell::before {
      content: '';
      position: fixed;
      inset-inline: 0;
      inset-block-start: calc(var(--header-h) - 1px);
      height: 1px;
      background-color: var(--header-divider);
      pointer-events: none;
      z-index: 20;
    }
  }

  .main-pane {
    display: flex;
    flex-direction: column;
    min-width: 0;
    height: 100%;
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
    gap: 16px;
    height: 100%;
    max-width: var(--content-max-w);
    margin-inline: auto;
    padding-inline: 14px;
  }

  .header-titles {
    min-width: 0;
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .mobile-brand-logo {
    display: none;
    width: 24px;
    height: 24px;
    flex-shrink: 0;
  }

  .header-title {
    font-size: 19px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .header-meta {
    margin-block-start: 2px;
    font-size: 12px;
    color: var(--text-3);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .header-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .header-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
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
    flex: 1;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }

  .content-inner {
    max-width: var(--content-max-w);
    margin-inline: auto;
    padding: 18px 14px 56px;
  }

  .content-inner.has-player {
    padding-block-end: 132px;
  }

  .mobile-switcher {
    display: none;
    gap: 4px;
    padding: 4px;
    margin-block-end: 12px;
    border-radius: var(--radius-md);
    background-color: var(--bg-elevated);
    border: 1px solid var(--hairline);
  }

  .switch-btn {
    flex: 1;
    min-height: 34px;
    border-radius: var(--radius-sm);
    font-size: 13.5px;
    font-weight: 550;
    color: var(--text-3);
  }

  .switch-btn.active {
    background-color: var(--accent-soft);
    color: var(--accent);
    font-weight: 600;
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .top-header {
      height: auto;
      min-height: 58px;
    }

    .header-inner {
      padding: 10px 16px;
    }

    .mobile-brand-logo {
      display: block;
    }

    .mobile-switcher {
      display: flex;
      margin-inline: 14px;
    }

    .content-inner {
      padding: 10px 0 calc(88px + env(safe-area-inset-bottom, 0px));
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
    font-size: 13.5px;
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
    font-size: 18px;
    font-weight: 650;
    color: var(--text-1);
  }

  .empty-copy {
    font-size: 14.5px;
    color: var(--text-3);
    max-width: 380px;
    line-height: 1.45;
  }

  .mobile-library {
    padding-block: 8px;
  }

  .lib-heading {
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--text-3);
    margin-block-end: 10px;
  }

  .lib-list {
    display: flex;
    flex-direction: column;
  }

  .lib-folder-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 46px;
    padding-inline: 4px;
    border-block-end: 1px solid var(--hairline);
    font-size: 16px;
    font-weight: 500;
    color: var(--text-1);
  }

  .lib-count {
    font-size: 13.5px;
    font-variant-numeric: tabular-nums;
    color: var(--text-3);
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
