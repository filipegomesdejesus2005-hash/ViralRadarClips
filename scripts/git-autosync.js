#!/usr/bin/env node
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(__dirname, '..');
const DEBOUNCE_MS = Number(process.env.GIT_AUTOSYNC_DEBOUNCE_MS || 8000);
const ONCE = process.argv.includes('--once');

const IGNORED_PREFIXES = [
  '.git',
  'node_modules',
  '.next',
  '.data',
  'out',
  'build'
];

function shouldIgnore(relPath) {
  if (!relPath) return true;
  const normalized = relPath.split(path.sep).join('/');
  if (IGNORED_PREFIXES.some((p) => normalized === p || normalized.startsWith(`${p}/`))) {
    return true;
  }
  const base = path.basename(normalized);
  if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example')) {
    return true;
  }
  if (base.endsWith('.tmp') || base.endsWith('.log') || base.endsWith('.tsbuildinfo')) {
    return true;
  }
  return false;
}

let syncing = false;
let pendingAgain = false;
let timer = null;

async function git(...args) {
  const { stdout, stderr } = await execFileAsync('git', args, { cwd: ROOT });
  return { stdout: stdout.trim(), stderr: stderr.trim() };
}

async function hasRemoteOrigin() {
  try {
    const { stdout } = await git('remote');
    return stdout.split(/\s+/).includes('origin');
  } catch {
    return false;
  }
}

async function runSync() {
  if (syncing) {
    pendingAgain = true;
    return;
  }
  syncing = true;

  try {
    const { stdout: statusOut } = await git('status', '--porcelain');
    if (!statusOut) {
      return;
    }

    await git('add', '-A');
    const { stdout: stagedOut } = await git('diff', '--cached', '--name-only');
    if (!stagedOut) {
      return;
    }

    const files = stagedOut.split('\n').filter(Boolean);
    const preview = files.slice(0, 3).join(', ') + (files.length > 3 ? ` (+${files.length - 3})` : '');
    const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const message = `chore(autosync): atualizar ${preview} [${timestamp}]`;

    await git('commit', '-m', message);
    console.log(`[autosync] Commit criado: ${message}`);

    if (await hasRemoteOrigin()) {
      const { stdout: branch } = await git('rev-parse', '--abbrev-ref', 'HEAD');
      await git('push', '-u', 'origin', branch || 'main');
      console.log(`[autosync] Enviado automaticamente para origin/${branch || 'main'}`);
    } else {
      console.log('[autosync] Remote "origin" ainda não configurado. Commit salvo localmente.');
    }
  } catch (err) {
    console.error('[autosync] Erro durante sincronização:', err.stderr || err.message);
  } finally {
    syncing = false;
    if (pendingAgain) {
      pendingAgain = false;
      scheduleSync();
    }
  }
}

function scheduleSync() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void runSync();
  }, DEBOUNCE_MS);
}

async function main() {
  await runSync();
  if (ONCE) return;

  console.log(
    `[autosync] Monitorando alterações em ${ROOT} (debounce: ${DEBOUNCE_MS / 1000}s)...`
  );

  fs.watch(ROOT, { recursive: true }, (_eventType, filename) => {
    if (!filename) return;
    if (shouldIgnore(String(filename))) return;
    scheduleSync();
  });
}

void main();
