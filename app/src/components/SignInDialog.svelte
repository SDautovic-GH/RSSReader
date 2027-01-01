<script lang="ts">
  import { friendlyAuthError } from '../adapters/firebase';
  import { appStore } from '../state/app.svelte';

  let dialogEl: HTMLDialogElement | undefined = $state();
  let email = $state('');
  let password = $state('');
  let mode = $state<'signin' | 'register'>('signin');
  let submitting = $state(false);
  let errorText = $state('');
  let noticeText = $state('');

  const isLocalhost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const shouldOpen = $derived(appStore.authReady && !appStore.user && appStore.mode === 'cloud');

  $effect(() => {
    if (!dialogEl) return;
    if (shouldOpen && !dialogEl.open) {
      dialogEl.showModal();
    } else if (!shouldOpen && dialogEl.open) {
      dialogEl.close();
    }
  });

  function handleCancel(event: Event): void {
    if (shouldOpen) {
      event.preventDefault();
    }
  }

  async function handleSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    errorText = '';
    noticeText = '';
    const trimmed = email.trim();
    if (!trimmed || !password) {
      errorText = 'Please enter your email and password.';
      return;
    }
    if (mode === 'register' && password.length < 6) {
      errorText = 'Password must be at least 6 characters.';
      return;
    }
    submitting = true;
    try {
      if (mode === 'signin') {
        await appStore.signIn(trimmed, password);
      } else {
        await appStore.register(trimmed, password);
      }
      password = '';
    } catch (err) {
      const code = (err as { code?: string })?.code;
      errorText = friendlyAuthError(code);
    } finally {
      submitting = false;
    }
  }

  async function handleReset(): Promise<void> {
    errorText = '';
    noticeText = '';
    const trimmed = email.trim();
    if (!trimmed) {
      errorText = 'Enter your email address first.';
      return;
    }
    submitting = true;
    try {
      await appStore.resetPassword(trimmed);
      noticeText = `Password reset email sent to ${trimmed}.`;
    } catch (err) {
      const code = (err as { code?: string })?.code;
      errorText = friendlyAuthError(code);
    } finally {
      submitting = false;
    }
  }
</script>

<dialog
  bind:this={dialogEl}
  class="signin-dialog"
  aria-labelledby="signin-title"
  oncancel={handleCancel}
>
  <form class="signin-form" onsubmit={handleSubmit}>
    <div class="heading-row">
      <img src="/favicon.svg" alt="" class="brand-logo" width="24" height="24" />
      <h1 id="signin-title" class="title">Brief</h1>
    </div>
    <p class="subtitle">
      {mode === 'signin'
        ? 'Sign in with your Today account to sync your live feeds.'
        : 'Create a new account to start syncing your feeds.'}
    </p>

    {#if errorText}
      <p class="banner error" role="alert">{errorText}</p>
    {/if}
    {#if noticeText}
      <p class="banner notice" role="status">{noticeText}</p>
    {/if}

    <label class="field">
      <span class="field-label">Email</span>
      <!-- svelte-ignore a11y_autofocus -->
      <input
        type="email"
        autocomplete="email"
        required
        autofocus
        bind:value={email}
        placeholder="you@example.com"
      />
    </label>

    <label class="field">
      <span class="field-label">Password</span>
      <input
        type="password"
        autocomplete={mode === 'signin' ? 'current-password' : 'new-password'}
        required
        bind:value={password}
        placeholder="••••••••"
      />
    </label>

    <button type="submit" class="primary-btn" disabled={submitting}>
      {#if submitting}
        Please wait…
      {:else if mode === 'signin'}
        Sign In
      {:else}
        Create Account
      {/if}
    </button>

    <div class="secondary-actions">
      <button
        type="button"
        class="text-btn"
        onclick={() => {
          mode = mode === 'signin' ? 'register' : 'signin';
          errorText = '';
          noticeText = '';
        }}
      >
        {mode === 'signin' ? 'Create account' : 'Back to sign in'}
      </button>
      {#if mode === 'signin'}
        <button type="button" class="text-btn" onclick={handleReset} disabled={submitting}>
          Forgot password?
        </button>
      {/if}
    </div>

    {#if isLocalhost}
      <div class="local-divider">
        <button
          type="button"
          class="local-btn"
          onclick={() => appStore.switchToLocalPreview()}
        >
          Continue in Local Preview
        </button>
      </div>
    {/if}
  </form>
</dialog>

<style>
  .signin-dialog {
    width: min(calc(100vw - 32px), 380px);
    padding: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background-color: var(--bg-canvas);
    color: var(--text-1);
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
  }

  .signin-dialog::backdrop {
    background-color: rgba(0, 0, 0, 0.65);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
  }

  .signin-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 26px;
  }

  .heading-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .brand-logo {
    width: 24px;
    height: 24px;
    display: block;
    flex-shrink: 0;
  }

  .title {
    font-size: 22px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }

  .subtitle {
    font-size: 14px;
    line-height: 1.45;
    color: var(--text-3);
    margin-block-end: 4px;
  }

  .banner {
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    font-size: 13px;
    line-height: 1.4;
  }

  .banner.error {
    background-color: var(--danger-bg);
    color: var(--danger);
  }

  .banner.notice {
    background-color: var(--accent-soft);
    color: var(--link);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .field-label {
    font-size: 13px;
    font-weight: 500;
    color: var(--text-2);
  }

  .field input {
    width: 100%;
    min-height: 42px;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background-color: var(--bg-elevated);
    color: var(--text-1);
    font-size: 15px;
  }

  .primary-btn {
    margin-block-start: 4px;
    min-height: 42px;
    border-radius: var(--radius-pill);
    background-color: var(--btn-primary-bg);
    color: #ffffff;
    font-size: 15px;
    font-weight: 600;
    transition: background-color 140ms ease, opacity 140ms ease;
  }

  .primary-btn:hover:not(:disabled) {
    background-color: var(--btn-primary-hover-bg);
  }

  .primary-btn:disabled {
    background-color: var(--btn-disabled-bg);
    color: var(--btn-disabled-fg);
    opacity: 1;
    cursor: default;
  }

  .secondary-actions {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-block-start: 2px;
  }

  .text-btn {
    font-size: 13px;
    color: var(--link);
    padding: 4px 2px;
  }

  .text-btn:hover {
    opacity: 0.8;
  }

  .local-divider {
    padding-block-start: 12px;
    border-block-start: 1px solid var(--hairline);
    text-align: center;
  }

  .local-btn {
    width: 100%;
    min-height: 36px;
    border-radius: var(--radius-pill);
    border: none;
    background-color: var(--btn-secondary-bg);
    color: var(--btn-secondary-fg);
    font-size: 13.5px;
    font-weight: 500;
    transition: background-color 140ms ease, color 140ms ease;
  }

  .local-btn:hover {
    background-color: var(--btn-secondary-hover-bg);
    color: var(--text-1);
  }
</style>
