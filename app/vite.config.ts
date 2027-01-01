import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

function resolveBuildVersion(): string {
  const now = new Date();
  const date = [
    now.getUTCFullYear(),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    String(now.getUTCDate()).padStart(2, '0'),
  ].join('.');
  const envSha = (process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA || '').slice(0, 7);
  if (envSha) return `${date}-${envSha}`;
  try {
    const gitSha = execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
    if (gitSha) return `${date}-${gitSha}`;
  } catch {
    // Fall back to timestamp if git metadata is unavailable
  }
  return `${date}-${now.getTime().toString(36).slice(-6)}`;
}

const buildVersion = resolveBuildVersion();

function stampServiceWorkerPlugin(version: string): Plugin {
  return {
    name: 'stamp-sw-cache-version',
    closeBundle() {
      const swPath = path.resolve(__dirname, 'dist', 'sw.js');
      if (!fs.existsSync(swPath)) return;
      const src = fs.readFileSync(swPath, 'utf8');
      const next = src.replace(
        /const CACHE_NAME = 'brief-[^']+';/,
        `const CACHE_NAME = 'brief-${version}';`,
      );
      if (next !== src) fs.writeFileSync(swPath, next, 'utf8');
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [svelte(), stampServiceWorkerPlugin(buildVersion)],
  define: {
    __APP_VERSION__: JSON.stringify(buildVersion),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
        },
      },
    },
  },
});
