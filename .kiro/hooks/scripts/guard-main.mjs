#!/usr/bin/env node
// G1 guard for Kiro PreToolUse (shell).
// Reads the tool call JSON on stdin, parses the shell command into words,
// and looks only at real git subcommands and push targets.
// Exit 2 blocks the call and sends stderr to the agent. Exit 0 allows it.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROTECTED = "main";

function readStdin() {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

// Split a shell line into segments of words. Quotes are kept inside one word.
// Segment breaks: ; && || | & and newlines.
export function splitCommand(line) {
  const segments = [];
  let words = [];
  let word = "";
  let hasWord = false;
  let quote = null;

  const endWord = () => {
    if (hasWord) words.push(word);
    word = "";
    hasWord = false;
  };
  const endSegment = () => {
    endWord();
    if (words.length > 0) segments.push(words);
    words = [];
  };

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else if (ch === "\\" && quote === '"' && i + 1 < line.length) {
        word += line[++i];
      } else {
        word += ch;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      hasWord = true;
      continue;
    }
    if (ch === "\\" && i + 1 < line.length) {
      word += line[++i];
      hasWord = true;
      continue;
    }
    if (ch === ";" || ch === "\n" || ch === "|" || ch === "&") {
      endSegment();
      continue;
    }
    if (ch === " " || ch === "\t") {
      endWord();
      continue;
    }
    word += ch;
    hasWord = true;
  }
  endSegment();
  return segments;
}

// git global options that take a separate value.
const GIT_OPTS_WITH_VALUE = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace"]);
// git push options that take a separate value.
const PUSH_OPTS_WITH_VALUE = new Set(["-o", "--push-option", "--repo", "--receive-pack", "--exec"]);

function currentBranch(dir) {
  try {
    return execFileSync("git", ["-C", dir, "branch", "--show-current"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

// -f, --force, --force-with-lease[=...], --force-if-includes, and short clusters like -uf.
function isForceOption(arg) {
  if (arg === "--force" || arg === "--force-if-includes") return true;
  if (arg === "--force-with-lease" || arg.startsWith("--force-with-lease=")) return true;
  return /^-[A-Za-z]*f[A-Za-z]*$/.test(arg);
}

function normalizeRef(ref, branch) {
  let r = ref.replace(/^\+/, "");
  if (r === "HEAD" || r === "@") r = branch;
  return r.replace(/^refs\/heads\//, "");
}

// Returns a block reason, or null to allow.
export function checkGit(words, dir, branchOf = currentBranch) {
  let i = 1;
  let gitDir = dir;
  while (i < words.length && words[i].startsWith("-")) {
    const opt = words[i];
    if (GIT_OPTS_WITH_VALUE.has(opt)) {
      if (opt === "-C" && i + 1 < words.length) gitDir = path.resolve(gitDir, words[i + 1]);
      i += 2;
    } else {
      i += 1;
    }
  }
  const sub = words[i];
  const args = words.slice(i + 1);
  if (!sub) return null;

  const branch = branchOf(gitDir);

  if (sub === "commit" && branch === PROTECTED) {
    return "G1: main에서 직접 커밋하지 않는다. 먼저 브랜치를 만든다. 예: git switch -c feat/patch-preview";
  }
  if (sub === "merge" && branch === PROTECTED) {
    return "G1: main에서 직접 merge하지 않는다. 기능 브랜치에서 PR로 합친다.";
  }
  if (sub === "push") {
    const positional = [];
    for (let j = 0; j < args.length; j++) {
      const a = args[j];
      if (a === "--all" || a === "--mirror") {
        return `G1: git push ${a}는 main까지 올린다. 기능 브랜치만 push한다.`;
      }
      if (PUSH_OPTS_WITH_VALUE.has(a)) {
        j += 1;
        continue;
      }
      if (isForceOption(a)) {
        return `G7: force push는 어떤 경우에도 하지 않는다 (${a}). 새 커밋이나 git revert로 바로잡는다.`;
      }
      if (a.startsWith("-")) continue;
      positional.push(a);
    }
    const refspecs = positional.slice(1);
    for (const spec of refspecs) {
      if (spec.startsWith("+")) {
        return `G7: force push는 어떤 경우에도 하지 않는다 (${spec}). 새 커밋이나 git revert로 바로잡는다.`;
      }
    }
    if (refspecs.length === 0) {
      if (branch === PROTECTED) {
        return "G1: main에서 인자 없는 git push는 main을 올린다. 기능 브랜치에서 push한다.";
      }
      return null;
    }
    for (const spec of refspecs) {
      const parts = spec.split(":");
      const dst = parts.length > 1 ? parts[parts.length - 1] : parts[0];
      if (normalizeRef(dst, branch) === PROTECTED) {
        return "G1: main에 직접 push하지 않는다. 기능 브랜치를 push하고 PR을 연다.";
      }
    }
  }
  return null;
}

export function checkLine(line, startDir, branchOf = currentBranch) {
  let dir = startDir;
  for (const words of splitCommand(line)) {
    // Skip leading env assignments like FOO=bar.
    let k = 0;
    while (k < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[k])) k++;
    const cmd = words.slice(k);
    if (cmd.length === 0) continue;
    if (cmd[0] === "cd" && cmd[1]) {
      dir = path.resolve(dir, cmd[1]);
      continue;
    }
    if (cmd[0] === "git") {
      const reason = checkGit(cmd, dir, branchOf);
      if (reason) return reason;
    }
  }
  return null;
}

function main() {
  let input;
  try {
    input = JSON.parse(readStdin() || "{}");
  } catch {
    process.exit(0);
  }
  const toolInput = input.tool_input ?? {};
  const line = typeof toolInput.command === "string" ? toolInput.command : "";
  if (!line) process.exit(0);
  const cwd = typeof input.cwd === "string" && input.cwd ? input.cwd : process.cwd();
  const reason = checkLine(line, cwd);
  if (reason) {
    process.stderr.write(`${reason}\n`);
    process.exit(2);
  }
  process.exit(0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
