#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${BOOBUG_E2E_PORT:-5173}"
URL="http://127.0.0.1:${PORT}/"
SERVER_PID=""

if ! command -v ego-browser >/dev/null 2>&1; then
  echo "[e2e] ego-browser is not installed."
  if [ "${REQUIRE_E2E:-0}" = "1" ]; then
    exit 1
  fi
  echo "[e2e] Skipping browser E2E (install ego-browser to enable)."
  exit 0
fi

cleanup() {
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" >/dev/null 2>&1 || true
    wait "$SERVER_PID" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

if ! curl -sf "$URL" >/dev/null 2>&1; then
  echo "[e2e] Starting Vite dev server on ${URL}..."
  (cd "$ROOT_DIR" && pnpm dev -- --port "$PORT" --strictPort >/tmp/boobug-e2e-vite.log 2>&1) &
  SERVER_PID=$!
  for _ in $(seq 1 40); do
    if curl -sf "$URL" >/dev/null 2>&1; then
      break
    fi
    sleep 0.25
  done
  if ! curl -sf "$URL" >/dev/null 2>&1; then
    echo "[e2e] Dev server failed to start. Log:"
    cat /tmp/boobug-e2e-vite.log || true
    exit 1
  fi
fi

echo "[e2e] Running Ego Lite E2E suite against ${URL}..."
ego-browser nodejs <<EOF
const URL = "${URL}";
const task = await taskSpace("boobug pre-push e2e");
const page = task.page("p1");

function assert(cond, msg) {
  if (!cond) throw new Error("E2E assertion failed: " + msg);
}

try {
  await page.goto(URL);
  await new Promise((r) => setTimeout(r, 1500));

  // 1. Initial EDIT mode, Manor + Editor + Status bar, Left rail enabled
  const initial = await page.evaluate(() => ({
    modePill: document.querySelector(".mode-pill")?.textContent ?? null,
    hasManor: !!document.querySelector(".manor-play"),
    hasEditor: !!document.querySelector(".cm-editor"),
    hasStatus: !!document.querySelector("[data-testid='editor-status']"),
    disabledRail: [...document.querySelectorAll(".rail-btn")].filter((b) => b.hasAttribute("disabled")).length,
  }));
  assert(initial.modePill === "EDIT · DAY", "Expected EDIT · DAY, got " + initial.modePill);
  assert(initial.hasManor, "Expected 3D manor to render in Edit mode");
  assert(initial.hasEditor, "Expected CodeMirror editor to render");
  assert(initial.hasStatus, "Expected editor status bar");
  assert(initial.disabledRail === 0, "Expected all left rail buttons enabled, disabled=" + initial.disabledRail);

  // 2. Left rail toggles Console, Inspector, Timeline in Edit mode
  await page.evaluate(() => {
    const btns = [...document.querySelectorAll(".rail-btn")];
    if (!document.querySelector("[data-testid='console']")) btns.find((b) => b.textContent?.includes("Console"))?.click();
    if (!document.querySelector("[data-testid='inspector']")) btns.find((b) => b.textContent?.includes("Inspector"))?.click();
    if (!document.querySelector(".timeline")) btns.find((b) => b.textContent?.includes("Timeline"))?.click();
  });
  await new Promise((r) => setTimeout(r, 250));
  const panels = await page.evaluate(() => ({
    console: !!document.querySelector("[data-testid='console']"),
    inspector: !!document.querySelector("[data-testid='inspector']"),
    timeline: !!document.querySelector(".timeline"),
  }));
  assert(panels.console && panels.inspector && panels.timeline, "Expected Console/Inspector/Timeline to open");

  // 3. Help modal opens and closes with Escape
  await page.click("button[aria-label='Help']", { label: "Open Help modal" });
  await new Promise((r) => setTimeout(r, 200));
  assert(await page.evaluate(() => !!document.querySelector("#help-modal-title")), "Help modal did not open");
  await page.keyboard.press("Escape");
  await new Promise((r) => setTimeout(r, 200));
  assert(await page.evaluate(() => !document.querySelector("#help-modal-title")), "Help modal did not close on Esc");

  // 4. Switch to a clean built-in C example if present, Start Debug, Step in/out, Explore/Play
  const hasExample = await page.evaluate(() => {
    const tabs = [...document.querySelectorAll(".etab")];
    // Built-in examples only (real C); a user copy such as "lantern-sample (copy).c" may hold anything.
    const target = tabs.find((t) => /^C?(clean|leak|lantern-sample)\.c/.test(t.textContent ?? ""));
    if (target) {
      target.click();
      return true;
    }
    return false;
  });
  if (hasExample) {
    await new Promise((r) => setTimeout(r, 250));
    await page.click(".btn-run", { label: "Start Debug" });
    // With clang + lldb-dap the program is compiled and started under LLDB first (about 1 s).
    await page.waitForFunction(
      () => document.querySelector(".mode-pill")?.textContent === "DEBUG · PLAY",
      undefined,
      { timeout: 15000 },
    ).catch(() => {});
    const modeAfterStart = await page.evaluate(() => document.querySelector(".mode-pill")?.textContent ?? null);
    assert(modeAfterStart === "DEBUG · PLAY", "Expected DEBUG · PLAY, got " + modeAfterStart);

    await page.click("button[aria-label='Step in']", { label: "Step in" });
    await new Promise((r) => setTimeout(r, 200));
    await page.click("button[aria-label='Step out']", { label: "Step out" });
    await new Promise((r) => setTimeout(r, 200));

    // Opening the code editor must preserve the game canvas.
    const playViewport = await page.evaluate(() => {
      const view = document.querySelector(".manor-viewport");
      return [view.clientWidth, view.clientHeight].join("x");
    });
    await page.click(".btn-mode", { label: "Switch to Explore" });
    await new Promise((r) => setTimeout(r, 250));
    const explore = await page.evaluate(() => ({
      modePill: document.querySelector(".mode-pill")?.textContent ?? null,
      dock: document.querySelector(".dock")?.getBoundingClientRect().width ?? 0,
      viewport: [document.querySelector(".manor-viewport").clientWidth,
        document.querySelector(".manor-viewport").clientHeight].join("x"),
    }));
    assert(explore.modePill === "DEBUG · EXPLORE", "Expected DEBUG · EXPLORE");
    assert(explore.dock > 0 && explore.viewport === playViewport, "Expected code editor over an unchanged canvas");

    await page.click(".btn-mode", { label: "Switch to Play" });
    await new Promise((r) => setTimeout(r, 250));

    // Console help command
    await page.fill(".console-input", "help");
    await page.keyboard.press("Enter");
    await new Promise((r) => setTimeout(r, 200));
    const hasHelpOut = await page.evaluate(() =>
      [...document.querySelectorAll(".console-cmd-line")].some((e) => e.textContent?.includes("jump <line>")),
    );
    assert(hasHelpOut, "Expected console help output");

    // Stop Debug -> Edit mode
    await page.click(".btn-stop", { label: "Stop Debug" });
    await new Promise((r) => setTimeout(r, 250));
    const afterStop = await page.evaluate(() => document.querySelector(".mode-pill")?.textContent ?? null);
    assert(afterStop === "EDIT · DAY", "Expected EDIT · DAY after Stop, got " + afterStop);
  }

  console.log("[e2e] All assertions passed!");
} finally {
  await task.finish({ keep: [] }).catch(() => {});
}
EOF
