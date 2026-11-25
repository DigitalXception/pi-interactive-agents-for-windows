/**
 * Regression tests for the retry-aware subagent lifecycle.
 *
 * Bug: an intermediate `agent_end` with `stopReason: "error"` (a provider
 * overload/rate-limit Pi is about to auto-retry) was treated as the terminal
 * outcome. The child wrote an `.exit` error sidecar and shut down, so the
 * parent's watcher reported a failed subagent, dropped its running registry
 * entry, and lost the result of the retry that would have succeeded.
 *
 * The fix: only `agent_settled` (final, notification-only) decides the outcome
 * of an auto-exit subagent; `agent_end` keeps a retrying run alive, and the
 * parent's watcher ignores an `.exit` sidecar while the surface is still alive.
 *
 * These tests drive the real extension factory in `subagent-done.ts` and the
 * real `pollForExit`/`exitSidecarIsTerminal` polling code — no subprocess is
 * spawned here. Live TUI integration is not exercised.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import subagentDoneExtension, {
  isRetryableRunFailure,
  findLatestAssistantError,
} from "../pi-extension/subagents/subagent-done.ts";
import { createSubagentActivityRecorder } from "../pi-extension/subagents/activity.ts";

const AUTO_EXIT_ENV = "PI_SUBAGENT_AUTO_EXIT";

function createTestDir(): string {
  return mkdtempSync(join(tmpdir(), "subagents-retry-"));
}

function assistant(overrides: Record<string, unknown> = {}): any {
  return { role: "assistant", content: [{ type: "text", text: "ok" }], stopReason: "stop", ...overrides };
}

interface Harness {
  emit(event: string, payload?: any): any[];
  shutdownCalls: number;
  restore(): void;
  sessionFile: string;
  dir: string;
  tools: any[];
  /** Activity snapshots written by the child's own recorder. */
  readActivity(): any | null;
}

/**
 * Load the real subagent-done extension with a capturing ExtensionAPI.
 * `autoExit` matches how index.ts launches an autonomous subagent
 * (PI_SUBAGENT_AUTO_EXIT=1), and the activity recorder is enabled so the test
 * can assert the status the parent's watcher would observe.
 */
function setupHarness(opts: { autoExit?: boolean; withActivity?: boolean } = {}): Harness {
  const dir = createTestDir();
  const sessionFile = join(dir, "subagent.jsonl");
  const activityFile = join(dir, "activity.json");
  const runningChildId = "child-1";

  const handlers = new Map<string, Array<(...args: any[]) => any>>();
  const tools: any[] = [];
  const api = {
    on(event: string, handler: (...args: any[]) => any) {
      if (!handlers.has(event)) handlers.set(event, []);
      handlers.get(event)!.push(handler);
    },
    registerTool(tool: any) {
      tools.push(tool);
    },
    registerCommand() {},
    registerRenderer() {},
    registerMessageRenderer() {},
    registerShortcut() {},
    registerFlag() {},
    sendUserMessage() {},
    sendMessage() {},
    getAllTools() {
      return [];
    },
  } as any;

  const saved: Record<string, string | undefined> = {};
  const env: Record<string, string | undefined> = {
    PI_SUBAGENT_SESSION: sessionFile,
    PI_SUBAGENT_NAME: "worker",
    PI_SUBAGENT_AGENT: "worker",
    PI_SUBAGENT_ID: opts.withActivity === false ? undefined : runningChildId,
    PI_SUBAGENT_ACTIVITY_FILE: opts.withActivity === false ? undefined : activityFile,
    [AUTO_EXIT_ENV]: (opts.autoExit ?? true) ? "1" : undefined,
  };
  for (const [key, value] of Object.entries(env)) {
    saved[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }

  subagentDoneExtension(api);

  const shutdownCallsAfter: Array<{ shutdownCalled: boolean }> = [];
  const harnessShutdown = { count: 0 };
  const ctx = {
    ui: { setWidget() {}, setStatus() {}, notify() {} },
    shutdown() {
      harnessShutdown.count += 1;
      shutdownCallsAfter.push({ shutdownCalled: true });
    },
  };

  const emit = (event: string, payload?: any) =>
    (handlers.get(event) ?? []).map((handler) => handler(payload, ctx));

  // session_start populates the widget and enables the recorder.
  emit("session_start", { type: "session_start" });

  return {
    dir,
    sessionFile,
    tools,
    emit,
    get shutdownCalls() {
      return harnessShutdown.count;
    },
    readActivity() {
      try {
        return JSON.parse(readFileSync(activityFile, "utf-8"));
      } catch {
        return null;
      }
    },
    restore() {
      // Stop the steer-inbox poller this factory installed on session_start; it
      // is intentionally ref'd (a detached child needs it) and would otherwise
      // keep the test process alive forever.
      try {
        emit("session_shutdown", { type: "session_shutdown", reason: "quit" });
      } catch {
        // Best effort.
      }
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

function readSidecar(sessionFile: string): any | null {
  try {
    return JSON.parse(readFileSync(`${sessionFile}.exit`, "utf-8"));
  } catch {
    return null;
  }
}

const OVERLOAD = { stopReason: "error", errorMessage: "Anthropic 529 Overloaded" };

describe("isRetryableRunFailure", () => {
  it("flags a stopReason=error run", () => {
    assert.equal(isRetryableRunFailure([assistant(OVERLOAD)]), true);
  });

  it("does not flag a clean stop or an abort", () => {
    assert.equal(isRetryableRunFailure([assistant()]), false);
    assert.equal(isRetryableRunFailure([assistant({ stopReason: "aborted" })]), false);
    assert.equal(isRetryableRunFailure(undefined), false);
  });

  it("ignores earlier errors once a later assistant message succeeded", () => {
    assert.equal(
      isRetryableRunFailure([assistant(OVERLOAD), { role: "user", content: [] }, assistant()]),
      false,
    );
  });
});

describe("subagent-done: intermediate agent_end error is not terminal", () => {
  it("keeps the session alive and does not write an .exit sidecar (error -> retry -> success)", () => {
    const h = setupHarness();
    try {
      h.emit("agent_start");
      // Intermediate failed attempt: Pi will retry.
      h.emit("message_end", { message: assistant(OVERLOAD) });
      h.emit("agent_end", { messages: [assistant(OVERLOAD)] });

      assert.equal(h.shutdownCalls, 0, "must not shut down an intermediate retry failure");
      assert.equal(readSidecar(h.sessionFile), null, "must not publish a terminal error sidecar");

      // Pi retries and the retry succeeds.
      h.emit("agent_start");
      h.emit("message_end", { message: assistant() });
      h.emit("agent_end", { messages: [assistant()] });
      assert.equal(h.shutdownCalls, 1, "clean completion still exits");
      assert.equal(readSidecar(h.sessionFile), null, "a recovered run is not a failure");
    } finally {
      h.restore();
    }
  });

  it("delivers exactly one shutdown for the whole retried run", () => {
    const h = setupHarness();
    try {
      h.emit("agent_start");
      for (let attempt = 0; attempt < 3; attempt++) {
        h.emit("message_end", { message: assistant(OVERLOAD) });
        h.emit("agent_end", { messages: [assistant(OVERLOAD)] });
      }
      assert.equal(h.shutdownCalls, 0, "three intermediate failures must not exit");

      h.emit("agent_start");
      h.emit("message_end", { message: assistant() });
      h.emit("agent_end", { messages: [assistant()] });
      // agent_settled after the successful agent_end must not double-shutdown.
      h.emit("agent_settled", { type: "agent_settled", aborted: false });

      assert.equal(h.shutdownCalls, 1, "exactly one shutdown for the run");
    } finally {
      h.restore();
    }
  });

  it("reports an exhausted-retry failure once, from agent_settled", () => {
    const h = setupHarness();
    try {
      h.emit("agent_start");
      h.emit("message_end", { message: assistant(OVERLOAD) });
      h.emit("agent_end", { messages: [assistant(OVERLOAD)] });
      assert.equal(h.shutdownCalls, 0);

      // Pi gave up: the run settles with the error still latest.
      h.emit("agent_settled", { type: "agent_settled", aborted: false });

      assert.equal(h.shutdownCalls, 1, "exhausted retries terminate the subagent");
      assert.deepEqual(readSidecar(h.sessionFile), {
        type: "error",
        errorMessage: "Anthropic 529 Overloaded",
        stopReason: "error",
      });

      // A duplicate settled notification must not re-notify or re-write.
      rmSync(`${h.sessionFile}.exit`, { force: true });
      h.emit("agent_settled", { type: "agent_settled", aborted: false });
      assert.equal(h.shutdownCalls, 1, "shutdown is exactly-once");
      assert.equal(readSidecar(h.sessionFile), null, "no second sidecar write");
    } finally {
      h.restore();
    }
  });

  it("exits immediately on a first-attempt success (no retry involved)", () => {
    const h = setupHarness();
    try {
      h.emit("agent_start");
      h.emit("message_end", { message: assistant() });
      h.emit("agent_end", { messages: [assistant()] });
      h.emit("agent_settled", { type: "agent_settled", aborted: false });
      assert.equal(h.shutdownCalls, 1);
      assert.equal(readSidecar(h.sessionFile), null);
    } finally {
      h.restore();
    }
  });

  it("does not exit on Escape/abort, and stays quiet on the following settle", () => {
    const h = setupHarness();
    try {
      h.emit("agent_start");
      h.emit("message_end", { message: assistant({ stopReason: "aborted" }) });
      h.emit("agent_end", { messages: [assistant({ stopReason: "aborted" })] });
      h.emit("agent_settled", { type: "agent_settled", aborted: true });
      assert.equal(h.shutdownCalls, 0, "an aborted run keeps the session open for inspection");
      assert.equal(readSidecar(h.sessionFile), null);

      // The human/orchestrator sends another turn; it completes and exits.
      h.emit("agent_start");
      h.emit("message_end", { message: assistant() });
      h.emit("agent_end", { messages: [assistant()] });
      h.emit("agent_settled", { type: "agent_settled", aborted: false });
      assert.equal(h.shutdownCalls, 1);
    } finally {
      h.restore();
    }
  });

  it("stays open while an ask_question reply is pending, then exits on the next settle", async () => {
    const h = setupHarness();
    try {
      h.emit("agent_start");
      const ask = h.tools.find((t) => t.name === "ask_question");
      assert.ok(ask, "ask_question is registered");
      await ask.execute("c1", { question: "which API?" }, undefined, undefined, {
        ui: { setWidget() {} },
        shutdown() {},
      });
      assert.ok(existsSync(`${h.sessionFile}.ask`), "the question signal is on disk");

      // The turn that asked the question ends and Pi settles: stay parked.
      h.emit("message_end", { message: assistant() });
      h.emit("agent_end", { messages: [assistant()] });
      h.emit("agent_settled", { type: "agent_settled", aborted: false });
      assert.equal(h.shutdownCalls, 0, "a pending question keeps the session open");
      assert.equal(readSidecar(h.sessionFile), null, "no failure sidecar while parked");

      // Reply arrives as the next turn, which completes normally.
      h.emit("input");
      h.emit("agent_start");
      h.emit("message_end", { message: assistant() });
      h.emit("agent_end", { messages: [assistant()] });
      h.emit("agent_settled", { type: "agent_settled", aborted: false });
      assert.equal(h.shutdownCalls, 1, "after the reply turn the subagent exits");
    } finally {
      h.restore();
    }
  });

  it("does nothing extra when auto-exit is off (interactive subagent)", () => {
    const h = setupHarness({ autoExit: false });
    try {
      h.emit("agent_start");
      h.emit("message_end", { message: assistant(OVERLOAD) });
      h.emit("agent_end", { messages: [assistant(OVERLOAD)] });
      h.emit("agent_settled", { type: "agent_settled", aborted: false });
      assert.equal(h.shutdownCalls, 0, "interactive subagents never auto-exit");
      assert.equal(readSidecar(h.sessionFile), null);
    } finally {
      h.restore();
    }
  });
});

describe("subagent-done: status is retained across a retry", () => {
  it("records an active phase while retrying instead of waiting/done", () => {
    const dir = createTestDir();
    const activityFile = join(dir, "activity.json");
    const recorder = createSubagentActivityRecorder({
      runningChildId: "child-1",
      activityFile,
      now: () => 1_000,
    });
    try {
      recorder.sessionStart();
      recorder.agentStart();
      recorder.agentEndRetrying();
      const activity = JSON.parse(readFileSync(activityFile, "utf-8"));
      assert.notEqual(activity.phase, "done", "a retrying run is not done");
      assert.notEqual(activity.phase, "waiting", "a retrying run is not idle");
      assert.equal(activity.phase, "active");
      assert.equal(activity.latestEvent, "agent_retry_wait");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the extension records a retrying (not waiting) snapshot on an error agent_end", () => {
    const h = setupHarness();
    try {
      h.emit("agent_start");
      h.emit("message_end", { message: assistant(OVERLOAD) });
      h.emit("agent_end", { messages: [assistant(OVERLOAD)] });
      const activity = h.readActivity();
      assert.ok(activity, "the child wrote an activity snapshot");
      assert.equal(activity.phase, "active");
      assert.equal(activity.latestEvent, "agent_retry_wait");
    } finally {
      h.restore();
    }
  });

  it("the extension records done only at the terminal outcome", () => {
    const h = setupHarness();
    try {
      h.emit("agent_start");
      h.emit("message_end", { message: assistant() });
      h.emit("agent_end", { messages: [assistant()] });
      const activity = h.readActivity();
      assert.equal(activity?.phase, "done");
    } finally {
      h.restore();
    }
  });
});

describe("pollForExit: a live surface suppresses a premature .exit sidecar", () => {
  it("exitSidecarIsTerminal waits for the surface to die or the grace period", async () => {
    const { exitSidecarIsTerminal } = await import("../pi-extension/subagents/tmux.ts");
    const dir = createTestDir();
    try {
      const exitFile = join(dir, "s.jsonl.exit");
      writeFileSync(exitFile, JSON.stringify({ type: "error", errorMessage: "529" }), "utf8");
      const now = Date.now();
      assert.equal(exitSidecarIsTerminal(exitFile, true, now), false, "fresh + alive => not terminal");
      assert.equal(exitSidecarIsTerminal(exitFile, false, now), true, "surface gone => terminal");
      utimesSync(exitFile, new Date(now - 10_000), new Date(now - 10_000));
      assert.equal(exitSidecarIsTerminal(exitFile, true, now), true, "stale sidecar => terminal");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a live subagent surface keeps polling past a stale-looking .exit sidecar", async () => {
    const surface = await import("../pi-extension/subagents/surface.ts");
    const { findBash } = await import("../pi-extension/subagents/process-backend.ts");
    if (!findBash()) {
      console.log("⚠️  no bash — skipping live-surface poll test");
      return;
    }
    const dir = createTestDir();
    process.env.PI_SUBAGENT_BACKEND = "process";
    const handle = surface.createSurface("retry-test");
    try {
      surface.sendLongCommand(handle, "sleep 3", { scriptPath: join(dir, "sleep.sh") });
      const sessionFile = join(dir, "s.jsonl");
      writeFileSync(sessionFile, "", "utf8");
      // The premature sidecar the old code fatalized on.
      writeFileSync(
        `${sessionFile}.exit`,
        JSON.stringify({ type: "error", errorMessage: "intermediate 529" }),
        "utf8",
      );

      // While the child is alive the watcher must NOT resolve as a failure.
      const early = await Promise.race([
        surface
          .pollForExit(handle, new AbortController().signal, { interval: 50, sessionFile })
          .then((result) => result),
        new Promise((resolve) => setTimeout(() => resolve("still-polling"), 800)),
      ]);
      assert.equal(early, "still-polling", "a live surface must not be reported as failed");
      assert.ok(existsSync(`${sessionFile}.exit`), "the sidecar is left for the real exit");
    } finally {
      surface.closeSurface(handle);
      delete process.env.PI_SUBAGENT_BACKEND;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
