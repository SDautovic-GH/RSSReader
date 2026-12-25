<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte';
  import { resolveFaviconUrl } from '../lib/sanitize';
  import { appStore } from '../state/app.svelte';
  import type { ActiveView } from '../types';

  interface SmartItem {
    view: ActiveView;
    label: string;
    icon: IconName;
  }

  const SMART_ITEMS: SmartItem[] = [
    { view: 'today', label: 'Unread', icon: 'inbox' },
    { view: 'read-later', label: 'Read Later', icon: 'bookmark' },
    { view: 'saved', label: 'Saved', icon: 'star' },
    { view: 'history', label: 'History', icon: 'clock' },
    { view: 'listen-later', label: 'Listen Later', icon: 'headphones' },
    { view: 'podcasts', label: 'Podcasts', icon: 'podcast' },
  ];

  function showRailBadge(view: ActiveView): boolean {
    return (
      view === 'today' ||
      view === 'read-later' ||
      view === 'listen-later' ||
      view === 'podcasts'
    );
  }

  function countFor(view: ActiveView): number {
    switch (view) {
      case 'today':
        return appStore.unreadCount;
      case 'read-later':
        return appStore.readLaterRaw.length;
      case 'saved':
        return appStore.savedRaw.length;
      case 'listen-later':
        return appStore.unplayedVoiceCount;
      case 'podcasts':
        return appStore.unplayedPodcastCount;
      default:
        return 0;
    }
  }
</script>

<aside
  class={['sidebar', appStore.sidebarCollapsed && 'collapsed']}
  aria-label="Primary navigation"
>
  <div class="sidebar-header">
    <button
      type="button"
      id="sidebar-toggle"
      class="brand-btn"
      onclick={() => appStore.toggleSidebar()}
      title={appStore.sidebarCollapsed ? 'Expand sidebar ([)' : 'Collapse sidebar ([)'}
      aria-label={appStore.sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
    >
      <span class="brand-mark" aria-hidden="true">
        <img src="/favicon.svg" alt="" class="brand-logo" width="24" height="24" />
        <span class="brand-panel-icon">
          <Icon name="panel-left" size={appStore.sidebarCollapsed ? 20 : 18} />
        </span>
      </span>
      {#if !appStore.sidebarCollapsed}
        <span class="brand-name">Brief</span>
      {/if}
    </button>

    {#if !appStore.sidebarCollapsed}
      <button
        type="button"
        class="icon-btn"
        onclick={() => appStore.toggleSidebar()}
        title="Collapse sidebar ([)"
        aria-label="Collapse sidebar"
      >
        <Icon name="panel-left" size={18} />
      </button>
    {/if}
  </div>

  <nav class="sidebar-scroll" aria-label="Views and subscriptions">
    <ul class="smart-list">
      {#each SMART_ITEMS as item (item.view)}
        <li>
          <button
            type="button"
            class={['smart-btn', appStore.activeView === item.view && 'active']}
            aria-current={appStore.activeView === item.view ? 'page' : undefined}
            aria-label={item.label}
            onclick={() => appStore.setView(item.view)}
            title={item.label}
          >
            <span class="smart-icon-wrap">
              <Icon
                name={item.icon}
                size={appStore.sidebarCollapsed ? 22 : 18}
                filled={appStore.activeView === item.view}
              />
            </span>
            {#if appStore.sidebarCollapsed && showRailBadge(item.view) && countFor(item.view) > 0}
              <span class={['rail-badge', item.view !== 'today' && 'is-secondary']}>
                {countFor(item.view) > 99 ? '99+' : countFor(item.view)}
              </span>
            {/if}
            {#if !appStore.sidebarCollapsed}
              <span class="smart-label">{item.label}</span>
              {#if countFor(item.view) > 0}
                <span class="row-count">{countFor(item.view)}</span>
              {/if}
            {/if}
          </button>
        </li>
      {/each}
    </ul>

    {#if !appStore.sidebarCollapsed}
      <div class="section-row">
        <button
          type="button"
          class="section-toggle"
          aria-expanded={!appStore.followingCollapsed}
          onclick={() => appStore.toggleFollowingSection()}
        >
          <Icon name={appStore.followingCollapsed ? 'chevron-right' : 'chevron-down'} size={14} />
          <span class="section-heading-text">Following</span>
          {#if appStore.folders.length > 0}
            <span class="row-count">{appStore.folders.length}</span>
          {/if}
        </button>
        <button
          type="button"
          class="section-add-btn"
          aria-label="Add feed"
          title="Add feed"
          onclick={() => appStore.openAddFeed()}
        >
          <Icon name="plus" size={15} />
        </button>
      </div>
      {#if !appStore.followingCollapsed}
        {#if appStore.folders.length === 0}
          <p class="empty-hint">
            {appStore.syncStatus === 'syncing' ? 'Loading feeds…' : 'No feeds yet'}
          </p>
        {:else}
          <ul class="folder-list">
            {#each appStore.folders as folder (folder.name)}
              <li>
                <div
                  class={[
                    'folder-row',
                    appStore.activeView === 'folder' && appStore.activeFolder === folder.name && 'active',
                  ]}
                >
                  <button
                    type="button"
                    class="chevron-btn"
                    onclick={() => appStore.toggleFolder(folder.name)}
                    aria-label={appStore.expandedFolders.has(folder.name)
                      ? `Collapse ${folder.name}`
                      : `Expand ${folder.name}`}
                    aria-expanded={appStore.expandedFolders.has(folder.name)}
                  >
                    <Icon
                      name={appStore.expandedFolders.has(folder.name) ? 'chevron-down' : 'chevron-right'}
                      size={15}
                    />
                  </button>
                  <button
                    type="button"
                    class="folder-btn"
                    onclick={() => appStore.setView('folder', folder.name)}
                  >
                    <span class="truncate">{folder.name}</span>
                    {#if folder.unreadCount > 0}
                      <span class="row-count">{folder.unreadCount}</span>
                    {/if}
                  </button>
                </div>

                {#if appStore.expandedFolders.has(folder.name)}
                  <ul class="feed-list">
                    {#each folder.feeds as feed (feed.url)}
                      <li>
                        <button
                          type="button"
                          class={[
                            'feed-btn',
                            appStore.activeView === 'feed' && appStore.activeFeedUrl === feed.url && 'active',
                          ]}
                          onclick={() => appStore.setView('feed', feed.url)}
                        >
                          {#if appStore.showSourceIcons}
                            {#if resolveFaviconUrl(feed.favicon, undefined, feed.url)}
                              <img
                                src={resolveFaviconUrl(feed.favicon, undefined, feed.url)}
                                alt=""
                                class="feed-favicon"
                                loading="lazy"
                                referrerpolicy="no-referrer"
                              />
                            {:else}
                              <span class="feed-fallback-icon"><Icon name="rss" size={14} /></span>
                            {/if}
                          {/if}
                          <span class="truncate">{feed.name}</span>
                          {#if (folder.feedUnreadCounts[feed.url] ?? 0) > 0}
                            <span class="row-count">{folder.feedUnreadCounts[feed.url]}</span>
                          {/if}
                        </button>
                      </li>
                    {/each}
                  </ul>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      {/if}
    {/if}
  </nav>

  <div class="sidebar-dock">
    <button
      type="button"
      class="dock-btn"
      onclick={() =>
        appStore.activeView === 'podcasts' ? appStore.openAddPodcast() : appStore.openAddFeed()}
      title={appStore.activeView === 'podcasts' ? 'Add podcast' : 'Add feed'}
      aria-label={appStore.activeView === 'podcasts' ? 'Add podcast' : 'Add feed'}
    >
      <Icon name="plus" size={appStore.sidebarCollapsed ? 20 : 18} />
      {#if !appStore.sidebarCollapsed}
        <span class="dock-label">
          {appStore.activeView === 'podcasts' ? 'Add Podcast' : 'Add Feed'}
        </span>
      {/if}
    </button>

    <button
      type="button"
      class="dock-btn"
      onclick={() =>
        appStore.activeView === 'podcasts'
          ? void appStore.refreshPodcasts(true)
          : void appStore.refresh()}
      disabled={appStore.syncStatus === 'syncing' || !appStore.user}
      title={appStore.activeView === 'podcasts' ? 'Refresh podcasts' : 'Refresh stories'}
      aria-label={appStore.activeView === 'podcasts' ? 'Refresh podcasts' : 'Refresh stories'}
    >
      <span class={[appStore.syncStatus === 'syncing' && 'spinning']}>
        <Icon name="refresh" size={appStore.sidebarCollapsed ? 20 : 18} />
      </span>
      {#if !appStore.sidebarCollapsed}
        <span class="dock-label">Refresh</span>
      {/if}
    </button>

    <button
      type="button"
      class="dock-btn"
      onclick={() => appStore.openSettings()}
      title="Settings"
      aria-label="Settings"
    >
      <Icon name="settings" size={appStore.sidebarCollapsed ? 20 : 18} />
      {#if !appStore.sidebarCollapsed}
        <span class="dock-label">Settings</span>
      {/if}
    </button>
  </div>
</aside>

<style>
  .sidebar {
    display: none;
    flex-direction: column;
    width: var(--sidebar-w);
    height: 100%;
    min-height: 0;
    overflow: hidden;
    background-color: var(--bg-canvas);
    min-width: 0;
    user-select: none;
  }

  .sidebar.collapsed {
    width: var(--sidebar-rail-w);
  }

  @media (min-width: 901px), (hover: hover) and (pointer: fine) {
    .sidebar {
      display: flex;
      position: sticky;
      inset-block-start: 0;
      align-self: start;
      height: 100vh;
    }
  }

  .sidebar-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: var(--header-h);
    padding-inline: 16px;
    border-block-end: 1px solid var(--header-divider);
    flex-shrink: 0;
  }

  .sidebar.collapsed .sidebar-header {
    justify-content: center;
    padding-inline: 0;
  }

  .brand-btn {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: 36px;
    padding: 4px 6px;
    border-radius: var(--radius-pill);
    color: var(--text-1);
    font-weight: 650;
    font-size: 17px;
    letter-spacing: -0.015em;
  }

  .sidebar.collapsed .brand-btn {
    width: 44px;
    height: 44px;
    padding: 0;
    justify-content: center;
    gap: 0;
    transition: background-color 140ms ease;
  }

  .brand-btn:hover {
    background-color: var(--bg-subtle);
  }

  .sidebar.collapsed .brand-btn:hover {
    background-color: var(--ghost-hover-bg);
  }

  .brand-mark {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
  }

  .brand-logo {
    width: 22px;
    height: 22px;
    display: block;
    transition: opacity 140ms ease;
  }

  .sidebar.collapsed .brand-mark,
  .sidebar.collapsed .brand-logo {
    width: 24px;
    height: 24px;
  }

  /* Optical centering: the RSS dot and thick arc bases sit on the left, so nudge +2px in rail mode. */
  .sidebar.collapsed .brand-logo {
    transform: translateX(2px);
  }

  .brand-panel-icon {
    position: absolute;
    inset: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    opacity: 0;
    color: var(--text-1);
    transition: opacity 140ms ease;
  }

  .sidebar.collapsed .brand-btn:hover .brand-logo {
    opacity: 0;
  }

  .sidebar.collapsed .brand-btn:hover .brand-panel-icon {
    opacity: 1;
  }

  .icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-pill);
    color: var(--text-3);
  }

  .icon-btn:hover {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .sidebar-scroll {
    flex: 1 1 0;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    padding: 16px 12px;
  }

  .sidebar.collapsed .sidebar-scroll {
    padding: 16px 0;
    scrollbar-width: none;
  }

  .sidebar.collapsed .sidebar-scroll::-webkit-scrollbar {
    display: none;
  }

  .smart-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .sidebar.collapsed .smart-list {
    align-items: center;
    gap: 8px;
  }

  .smart-btn {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 38px;
    padding: 6px 12px;
    border-radius: var(--radius-pill);
    color: var(--text-2);
    font-size: calc(16px * var(--app-zoom, 1));
    font-weight: 500;
    text-align: start;
  }

  .smart-btn:hover:not(.active) {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .smart-btn.active {
    background-color: var(--accent-soft);
    color: var(--accent);
    font-weight: 600;
  }

  /* Collapsed rail: uniform 44px circles with accent-soft active ring and filled icon. */
  .sidebar.collapsed .smart-btn {
    position: relative;
    width: 44px;
    height: 44px;
    min-height: 44px;
    padding: 0;
    justify-content: center;
    gap: 0;
    border-radius: var(--radius-pill);
    color: var(--text-1);
    background-color: transparent;
    transition: background-color 140ms ease, color 140ms ease;
  }

  .sidebar.collapsed .smart-icon-wrap {
    opacity: 0.84;
    transition: opacity 140ms ease;
  }

  .sidebar.collapsed .smart-btn:hover .smart-icon-wrap,
  .sidebar.collapsed .smart-btn.active .smart-icon-wrap {
    opacity: 1;
  }

  .sidebar.collapsed .smart-btn:hover:not(.active) {
    background-color: var(--ghost-bg);
    color: var(--text-1);
  }

  .sidebar.collapsed .smart-btn.active {
    background-color: rgba(17, 24, 39, 0.09);
    color: var(--text-1);
  }

  :global(:root.dark) .sidebar.collapsed .smart-btn.active {
    background-color: rgba(255, 255, 255, 0.13);
    color: #f5f5f7;
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not(.light)) .sidebar.collapsed .smart-btn.active {
      background-color: rgba(255, 255, 255, 0.13);
      color: #f5f5f7;
    }
  }

  .smart-icon-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .rail-badge {
    position: absolute;
    inset-block-start: -1px;
    inset-inline-end: -3px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 16px;
    height: 16px;
    padding-inline: 4px;
    border-radius: var(--radius-pill);
    background-color: var(--accent);
    color: #ffffff;
    font-size: 9.5px;
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    box-shadow: 0 0 0 2px var(--bg-canvas);
  }

  .rail-badge.is-secondary {
    background-color: var(--badge-neutral-bg);
    color: var(--badge-neutral-fg);
  }

  .smart-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row-count {
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    color: var(--text-3);
    margin-inline-start: auto;
  }

  .smart-btn.active .row-count {
    color: var(--accent);
  }

  .section-row {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-block: 18px 6px;
  }

  .section-toggle {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    min-width: 0;
    padding: 4px 8px;
    border-radius: var(--radius-pill);
    color: var(--text-3);
    text-align: start;
  }

  .section-toggle:hover {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .section-add-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: var(--radius-pill);
    color: var(--text-3);
    flex-shrink: 0;
  }

  .section-add-btn:hover {
    background-color: var(--bg-subtle);
    color: var(--accent);
  }

  .section-heading-text {
    font-size: 12.5px;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .empty-hint {
    margin: 8px 12px;
    font-size: 14px;
    color: var(--text-3);
  }

  .folder-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .folder-row {
    display: flex;
    align-items: center;
    min-height: 36px;
    border-radius: var(--radius-pill);
    padding-inline: 4px 10px;
  }

  .folder-row:hover:not(.active) {
    background-color: var(--bg-subtle);
  }

  .folder-row.active {
    background-color: var(--accent-soft);
    color: var(--accent);
  }

  .chevron-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: var(--radius-pill);
    color: var(--text-3);
    flex-shrink: 0;
  }

  .chevron-btn:hover {
    background-color: var(--bg-elevated);
    color: var(--text-1);
  }

  .folder-btn {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    min-height: 34px;
    padding-inline: 4px 2px;
    font-size: calc(15px * var(--app-zoom, 1));
    font-weight: 500;
    text-align: start;
  }

  .feed-list {
    display: flex;
    flex-direction: column;
    gap: 1px;
    margin-block: 2px 6px;
    padding-inline-start: 28px;
  }

  .feed-btn {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 32px;
    padding: 4px 10px 4px 6px;
    border-radius: var(--radius-pill);
    font-size: calc(15px * var(--app-zoom, 1));
    color: var(--text-2);
    text-align: start;
  }

  .feed-btn:hover:not(.active) {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .feed-btn.active {
    background-color: var(--accent-soft);
    color: var(--accent);
    font-weight: 500;
  }

  .feed-favicon {
    width: 15px;
    height: 15px;
    border-radius: 3px;
    flex-shrink: 0;
    object-fit: cover;
  }

  .feed-fallback-icon {
    display: inline-flex;
    color: var(--text-3);
  }

  .truncate {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .sidebar-dock {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 10px 12px 14px;
    border-block-start: 1px solid var(--hairline);
    flex-shrink: 0;
  }

  .sidebar.collapsed .sidebar-dock {
    position: relative;
    align-items: center;
    gap: 6px;
    padding: 14px 0 18px;
    border-block-start: none;
  }

  .sidebar.collapsed .sidebar-dock::before {
    content: '';
    width: 24px;
    height: 1px;
    background-color: var(--hairline);
    margin-block-end: 6px;
  }

  .dock-btn {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 36px;
    padding: 6px 12px;
    border-radius: var(--radius-pill);
    color: var(--text-2);
    font-size: 15px;
    font-weight: 500;
  }

  .dock-btn:hover:not(:disabled) {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .dock-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .sidebar.collapsed .dock-btn {
    width: 44px;
    height: 44px;
    min-height: 44px;
    padding: 0;
    justify-content: center;
    gap: 0;
    color: var(--text-1);
    opacity: 0.72;
    transition: background-color 140ms ease, color 140ms ease, opacity 140ms ease;
  }

  .sidebar.collapsed .dock-btn:hover:not(:disabled) {
    background-color: var(--ghost-hover-bg);
    color: var(--text-1);
    opacity: 1;
  }

  .sidebar.collapsed .dock-btn:disabled {
    opacity: 0.32;
    cursor: default;
  }

  .dock-label {
    white-space: nowrap;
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
