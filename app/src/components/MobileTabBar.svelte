<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte';
  import { appStore, type MobileTab } from '../state/app.svelte';

  const TABS: { id: MobileTab; label: string; icon: IconName }[] = [
    { id: 'today', label: 'Unread', icon: 'inbox' },
    { id: 'library', label: 'Library', icon: 'library' },
    { id: 'bookmarks', label: 'Bookmarks', icon: 'bookmark' },
    { id: 'audio', label: 'Audio', icon: 'headphones' },
  ];
</script>

<nav class="mobile-tab-bar" aria-label="Mobile navigation">
  <div class="capsule">
    {#each TABS as tab (tab.id)}
      <button
        type="button"
        class={['tab-btn', appStore.mobileTab === tab.id && 'active']}
        aria-label={tab.label}
        aria-current={appStore.mobileTab === tab.id ? 'page' : undefined}
        onclick={() => appStore.setMobileTab(tab.id)}
      >
        <span class="tab-icon-wrap">
          <Icon name={tab.icon} size={20} filled={appStore.mobileTab === tab.id} />
          {#if tab.id === 'today' && appStore.unreadCount > 0}
            <span class="tab-badge">{appStore.unreadCount > 99 ? '99+' : appStore.unreadCount}</span>
          {/if}
        </span>
      </button>
    {/each}
  </div>
</nav>

<style>
  .mobile-tab-bar {
    display: none;
    position: fixed;
    inset-inline: 0;
    inset-block-end: calc(10px + env(safe-area-inset-bottom, 0px));
    justify-content: center;
    padding-inline: 16px;
    pointer-events: none;
    z-index: 40;
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .mobile-tab-bar {
      display: flex;
    }
  }

  .capsule {
    pointer-events: auto;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    align-items: center;
    width: min(100%, 340px);
    height: 44px;
    padding: 3px;
    border-radius: var(--radius-pill);
    background-color: var(--bg-glass);
    border: 1px solid var(--border-glass);
    -webkit-backdrop-filter: blur(20px) saturate(180%);
    backdrop-filter: blur(20px) saturate(180%);
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.28);
  }

  .tab-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    border-radius: var(--radius-pill);
    color: var(--text-2);
  }

  .tab-btn.active {
    background-color: var(--bg-glass-active);
    color: var(--text-1);
  }

  .tab-icon-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .tab-badge {
    position: absolute;
    inset-block-start: -5px;
    inset-inline-end: -10px;
    min-width: 15px;
    height: 15px;
    padding-inline: 3px;
    border-radius: var(--radius-pill);
    background-color: var(--accent);
    color: #ffffff;
    font-size: 9.5px;
    font-weight: 700;
    line-height: 15px;
    text-align: center;
  }
</style>
