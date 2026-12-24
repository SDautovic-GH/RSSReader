<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from './components/Icon.svelte';
  import MobileTabBar from './components/MobileTabBar.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import SignInDialog from './components/SignInDialog.svelte';
  import StoryPreviewCard from './components/StoryPreviewCard.svelte';
  import { formatTodayHeading } from './lib/sanitize';
  import { appStore } from './state/app.svelte';
  import { applyTheme } from './storage/boot';

  const heading = $derived(
    appStore.activeView === 'today' ? formatTodayHeading() : appStore.activeTitle,
  );

  const phaseHint = $derived.by(() => {
    switch (appStore.activeView) {
      case 'read-later':
        return 'Durable Read Later sync arrives in Phase 2.';
      case 'saved':
        return 'Saved items sync arrives in Phase 2.';
      case 'history':
        return '90-day Reading History arrives in Phase 2.';
      case 'listen-later':
        return 'Listen Later Neural TTS queue arrives in Phase 3.';
      case 'podcasts':
        return 'Podcast subscriptions & Lock Screen player arrive in Phase 3.';
      default:
        return '';
    }
  });

  const statusText = $derived.by(() => {
    const account = appStore.user?.email ? ` · ${appStore.user.email}` : '';
    const base = `Brief Preview${account} · ${appStore.feeds.length} feeds · ${appStore.stories.length} stories · ${appStore.unreadCount} unread`;
    if (appStore.mode === 'local') return `${base} · Local`;
    if (appStore.syncStatus === 'syncing') return `${base} · Syncing…`;
    if (appStore.syncStatus === 'error') return `${base} · Error`;
    return base;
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
          <h1 class="header-title">{heading}</h1>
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
            class="header-btn mobile-only"
            onclick={() => appStore.cycleTheme()}
            aria-label={`Theme: ${appStore.theme}`}
            title={`Theme: ${appStore.theme}`}
          >
            <Icon
              name={appStore.theme === 'dark' ? 'moon' : appStore.theme === 'light' ? 'sun' : 'contrast'}
              size={18}
            />
          </button>
        </div>
      </div>
    </header>

    <main class="content-scroll">
      <div class="content-inner">
        {#if appStore.errorMessage}
          <p class="error-banner" role="alert">{appStore.errorMessage}</p>
        {/if}

        {#if appStore.mobileTab === 'library'}
          <section class="mobile-library" aria-label="Following">
            <h2 class="lib-heading">Following</h2>
            {#if appStore.folders.length === 0}
              <p class="empty-state">No feeds loaded yet.</p>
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
        {:else if appStore.isPlaceholderView}
          <section class="empty-state" aria-label={appStore.activeTitle}>
            <h2 class="empty-title">{appStore.activeTitle}</h2>
            <p class="empty-copy">{phaseHint}</p>
          </section>
        {:else if appStore.visibleStories.length === 0}
          <section class="empty-state" aria-label="All caught up">
            <h2 class="empty-title">
              {appStore.syncStatus === 'syncing' ? 'Checking for stories…' : 'All caught up'}
            </h2>
            <p class="empty-copy">
              {appStore.syncStatus === 'syncing'
                ? 'Pulling your latest server-polled stories.'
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
              />
            {/each}
          </div>
        {/if}
      </div>
    </main>
  </div>
</div>

<MobileTabBar />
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
      grid-template-columns: var(--sidebar-w) minmax(0, 1fr);
    }

    .shell.sidebar-is-collapsed {
      grid-template-columns: var(--sidebar-rail-w) minmax(0, 1fr);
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
    padding-inline: 20px;
  }

  .header-titles {
    min-width: 0;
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

  .mobile-only {
    display: none;
  }

  .content-scroll {
    flex: 1;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }

  .content-inner {
    max-width: var(--content-max-w);
    margin-inline: auto;
    padding: 12px 6px 48px;
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .top-header {
      height: auto;
      min-height: 58px;
    }

    .header-inner {
      padding: 10px 16px;
    }

    .mobile-only {
      display: inline-flex;
    }

    .content-inner {
      padding: 8px 16px calc(88px + env(safe-area-inset-bottom, 0px));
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
    min-height: 280px;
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
