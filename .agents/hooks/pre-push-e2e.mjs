#!/usr/bin/env node
// Antigravity PreToolUse hook: intercepts `run_command` calls containing `git push`
// and runs `pnpm typecheck` + Ego Lite E2E (`scripts/e2e.sh`) before allowing the push.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function respond(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

const raw = readStdin().trim();
if (!raw) {
  respond({ decision: 'allow' });
  process.exit(0);
}

let input;
try {
  input = JSON.parse(raw);
} catch {
  respond({ decision: 'allow' });
  process.exit(0);
}

const cmd = String(input?.toolCall?.args?.CommandLine ?? '');
if (!/\bgit\s+push\b/.test(cmd) || /\bSKIP_E2E=1\b/.test(cmd)) {
  respond({ decision: 'allow' });
  process.exit(0);
}

const cwd = input?.cwd || process.cwd();

function runStep(label, command, args) {
  const res = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    timeout: 110_000,
    env: { ...process.env, REQUIRE_E2E: '1' },
  });
  if (res.status !== 0) {
    const out = [res.stdout, res.stderr].filter(Boolean).join('\n').trim();
    const tail = out.split('\n').slice(-20).join('\n');
    return { ok: false, message: `${label} failed (exit ${res.status}):\n${tail}` };
  }
  return { ok: true };
}

const tc = runStep('pnpm typecheck', 'pnpm', ['typecheck']);
if (!tc.ok) {
  respond({ decision: 'deny', reason: `Pre-push hook blocked git push.\n${tc.message}` });
  process.exit(0);
}

const e2e = runStep('Ego Lite E2E (scripts/e2e.sh)', 'bash', ['scripts/e2e.sh']);
if (!e2e.ok) {
  respond({ decision: 'deny', reason: `Pre-push hook blocked git push.\n${e2e.message}` });
  process.exit(0);
}

respond({ decision: 'allow', reason: 'Pre-push typecheck + Ego Lite E2E passed.' });
