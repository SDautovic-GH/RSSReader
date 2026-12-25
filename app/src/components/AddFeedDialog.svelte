<script lang="ts">
  import Icon from './Icon.svelte';
  import { appStore } from '../state/app.svelte';

  let dialogEl: HTMLDialogElement | undefined = $state();
  let urlInputEl: HTMLInputElement | undefined = $state();
  let pressedOutside = false;

  let feedUrl = $state('');
  let feedTitle = $state('');
  let selectedCategory = $state('');
  let newCategory = $state('');
  let errorMsg = $state('');
  let submitting = $state(false);

  const isEditing = $derived(Boolean(appStore.editingFeed));

  const existingCategories = $derived.by(() => {
    const set = new Set<string>(appStore.folders.map((f) => f.name));
    if (set.size === 0) set.add('General');
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  });

  $effect(() => {
    if (!dialogEl) return;
    if (appStore.addFeedOpen && !dialogEl.open) {
      errorMsg = '';
      if (appStore.editingFeed) {
        feedUrl = appStore.editingFeed.url;
        feedTitle = appStore.editingFeed.name;
        selectedCategory = appStore.editingFeed.category || existingCategories[0] || 'General';
      } else {
        feedUrl = '';
        feedTitle = '';
        selectedCategory = existingCategories[0] || 'General';
      }
      newCategory = '';
      dialogEl.showModal();
      setTimeout(() => urlInputEl?.focus(), 40);
    } else if (!appStore.addFeedOpen && dialogEl.open) {
      dialogEl.close();
    }
  });

  function isOutside(event: PointerEvent, dlg: HTMLDialogElement): boolean {
    const r = dlg.getBoundingClientRect();
    return (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    );
  }

  function handlePointerDown(event: PointerEvent): void {
    if (!dialogEl || 'closedBy' in HTMLDialogElement.prototype) return;
    pressedOutside = isOutside(event, dialogEl);
  }

  function handlePointerUp(event: PointerEvent): void {
    if (!dialogEl || 'closedBy' in HTMLDialogElement.prototype) return;
    if (pressedOutside && isOutside(event, dialogEl)) {
      dialogEl.close();
    }
    pressedOutside = false;
  }

  function handleClose(): void {
    if (dialogEl) dialogEl.returnValue = '';
    feedUrl = '';
    feedTitle = '';
    newCategory = '';
    errorMsg = '';
    submitting = false;
    appStore.closeAddFeed();
  }

  async function handleSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!feedUrl.trim() || submitting) return;
    submitting = true;
    errorMsg = '';
    const category =
      selectedCategory === '__new__' ? newCategory.trim() || 'General' : selectedCategory || 'General';
    const res = appStore.editingFeed
      ? await appStore.updateFeed(appStore.editingFeed, feedUrl.trim(), feedTitle.trim(), category)
      : await appStore.addFeed(feedUrl.trim(), feedTitle.trim(), category);
    submitting = false;
    if (res.ok) {
      dialogEl?.close();
    } else {
      errorMsg = res.error || (appStore.editingFeed ? 'Could not update feed.' : 'Could not add feed.');
    }
  }

  function switchToPodcast(): void {
    const raw = feedUrl.trim();
    const isUrl = /^https?:\/\//i.test(raw);
    dialogEl?.close();
    appStore.openAddPodcast({
      url: isUrl ? raw : undefined,
      query: !isUrl ? raw || feedTitle.trim() : undefined,
    });
  }
</script>

<dialog
  bind:this={dialogEl}
  class="sheet-dialog"
  aria-labelledby="add-feed-title"
  {...({ closedby: 'any' } as Record<string, string>)}
  onclose={handleClose}
  onpointerdown={handlePointerDown}
  onpointerup={handlePointerUp}
>
  <form class="sheet-body" onsubmit={handleSubmit}>
    <header class="sheet-header">
      <h1 id="add-feed-title" class="sheet-title">{isEditing ? 'Edit Feed' : 'Add Feed'}</h1>
      <button
        type="button"
        class="close-btn"
        onclick={() => dialogEl?.close()}
        aria-label="Close"
      >
        <Icon name="x" size={18} />
      </button>
    </header>

    <div class="field-group">
      <label class="field-label" for="add-feed-url">Website or feed URL, @bsky, substack:name, medium:user</label>
      <input
        bind:this={urlInputEl}
        id="add-feed-url"
        type="text"
        inputmode="url"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        placeholder="https://daringfireball.net or feed URL"
        bind:value={feedUrl}
        required
      />
    </div>

    <div class="field-group">
      <label class="field-label" for="add-feed-name">Title (optional)</label>
      <input
        id="add-feed-name"
        type="text"
        placeholder="Auto-filled from feed URL"
        bind:value={feedTitle}
      />
    </div>

    <div class="field-group">
      <label class="field-label" for="add-feed-folder">Folder</label>
      <select id="add-feed-folder" bind:value={selectedCategory}>
        {#each existingCategories as cat (cat)}
          <option value={cat}>{cat}</option>
        {/each}
        <option value="__new__">+ New folder…</option>
      </select>
    </div>

    {#if selectedCategory === '__new__'}
      <div class="field-group">
        <label class="field-label" for="add-feed-new-folder">New folder name</label>
        <input
          id="add-feed-new-folder"
          type="text"
          placeholder="e.g. Science"
          bind:value={newCategory}
        />
      </div>
    {/if}

    {#if !isEditing}
      <button type="button" class="switch-link" onclick={switchToPodcast}>
        <Icon name="podcast" size={14} />
        <span>Adding a podcast? Search or add podcast →</span>
      </button>
    {/if}

    {#if errorMsg}
      <p class="form-error" role="alert">{errorMsg}</p>
    {/if}

    <footer class="sheet-actions">
      <button type="button" class="btn-secondary" onclick={() => dialogEl?.close()}>
        Cancel
      </button>
      <button type="submit" class="btn-primary" disabled={submitting || !feedUrl.trim()}>
        {submitting ? (isEditing ? 'Saving…' : 'Adding…') : isEditing ? 'Save Changes' : 'Add Feed'}
      </button>
    </footer>
  </form>
</dialog>

<style>
  .sheet-dialog {
    width: min(calc(100vw - 28px), 440px);
    max-height: min(88vh, 640px);
    padding: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background-color: var(--bg-canvas);
    color: var(--text-1);
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
    overflow-y: auto;
  }

  .sheet-dialog::backdrop {
    background-color: rgba(0, 0, 0, 0.62);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
  }

  @media (prefers-reduced-motion: no-preference) {
    .sheet-dialog[open] {
      transition: opacity 160ms cubic-bezier(0.2, 0.8, 0.2, 1),
        transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    @starting-style {
      .sheet-dialog[open] {
        opacity: 0;
        transform: translateY(6px) scale(0.985);
      }
    }
  }

  .sheet-body {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 20px 22px 22px;
  }

  .sheet-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-block-end: 10px;
    border-block-end: 1px solid var(--hairline);
  }

  .sheet-title {
    font-size: 18px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }

  .close-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    border-radius: var(--radius-pill);
    color: var(--text-3);
  }

  .close-btn:hover {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .field-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .field-label {
    font-size: 12.5px;
    font-weight: 550;
    color: var(--text-2);
  }

  .field-group input,
  .field-group select {
    width: 100%;
    min-height: 40px;
    padding: 8px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    background-color: var(--bg-elevated);
    color: var(--text-1);
    font-size: 14.5px;
  }

  .field-group select {
    border-radius: var(--radius-pill);
  }

  .field-group input:focus,
  .field-group select:focus {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .switch-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    align-self: flex-start;
    font-size: 13px;
    color: var(--link);
    padding-block: 2px;
  }

  .switch-link:hover {
    opacity: 0.8;
  }

  .form-error {
    padding: 8px 12px;
    border-radius: var(--radius-sm);
    background-color: var(--danger-bg);
    color: var(--danger);
    font-size: 13px;
  }

  .sheet-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    padding-block-start: 6px;
  }

  .btn-secondary,
  .btn-primary {
    min-height: 38px;
    padding-inline: 16px;
    border-radius: var(--radius-pill);
    font-size: 14px;
    font-weight: 600;
  }

  .btn-secondary {
    border: 1px solid var(--border);
    color: var(--text-2);
  }

  .btn-secondary:hover {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .btn-primary {
    background-color: var(--accent);
    color: #ffffff;
  }

  .btn-primary:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
