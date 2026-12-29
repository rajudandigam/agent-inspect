import { AsyncLocalStorage } from "node:async_hooks";

import { extractCorrelationMetadata } from "./correlation-metadata.js";
import type { ExecutionContext, TraceCorrelationMetadata } from "./types.js";
import {
  resolveTraceSafetyOptions,
  type TraceSafetyOptions,
} from "./trace-event-safety.js";

type RuntimeExecutionContext = ExecutionContext & {
  currentStepId?: string;
  currentDepth: number;
  traceSafety: TraceSafetyOptions;
};

/**
 * Versioned process key so packed CJS root and `/advanced` entrypoints share one
 * AsyncLocalStorage instance. Bump the suffix only when the store shape is incompatible.
 * createInspector keeps a separate per-instance ALS in inspector-runtime.ts.
 */
const GLOBAL_CONTEXT_ALS_KEY = "agent-inspect:execution-context-als:v1";

type GlobalAlsHost = typeof globalThis & {
  [GLOBAL_CONTEXT_ALS_KEY]?: AsyncLocalStorage<RuntimeExecutionContext>;
};

function getSharedContextStorage(): AsyncLocalStorage<RuntimeExecutionContext> {
  const host = globalThis as GlobalAlsHost;
  const existing = host[GLOBAL_CONTEXT_ALS_KEY];
  if (existing instanceof AsyncLocalStorage) {
    return existing;
  }
  const created = new AsyncLocalStorage<RuntimeExecutionContext>();
  host[GLOBAL_CONTEXT_ALS_KEY] = created;
  return created;
}

const storage = getSharedContextStorage();

// A disabled boundary is a passthrough, including when nested in an active run.
// Keep its diagnostic flag separate from the public execution context. Like the
// run store, this must work across independently bundled CJS and ESM entries.
const DISABLED_KEY = "agent-inspect:disabled-boundary-als:v1";
const disabledHost = globalThis as typeof globalThis & {
  [DISABLED_KEY]?: AsyncLocalStorage<true>;
};

export function runWithTracingDisabled<T>(fn: () => T): T {
  const disabled = (disabledHost[DISABLED_KEY] ??= new AsyncLocalStorage<true>());
  return disabled.run(true, fn);
}

export function inDisabledBoundary(): boolean {
  return disabledHost[DISABLED_KEY]?.getStore() === true;
}

function toPublicContext(ctx: RuntimeExecutionContext): ExecutionContext {
  return {
    runId: ctx.runId,
    runName: ctx.runName,
    traceDir: ctx.traceDir,
    silent: ctx.silent,
    metadata: ctx.metadata,
  };
}

function invoke<T>(fn: () => T | Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      Promise.resolve(fn()).then(resolve, reject);
    } catch (e) {
      reject(e);
    }
  });
}

/** Returns the active run context, without internal step fields. */
export function getCurrentContext(): ExecutionContext | undefined {
  try {
    const s = storage.getStore();
    if (!s) return undefined;
    return toPublicContext(s);
  } catch {
    return undefined;
  }
}

/** Active `runId` when inside `runWithContext`, else `undefined`. */
export function getCurrentRunId(): string | undefined {
  try {
    return storage.getStore()?.runId;
  } catch {
    return undefined;
  }
}

/**
 * Correlation metadata for the active run (`correlationId`, `requestId`, `decisionId`, `groupId`).
 * `undefined` outside `inspectRun` / `maybeInspectRun` or when no correlation fields were set.
 */
export function getCurrentCorrelationMetadata():
  | TraceCorrelationMetadata
  | undefined {
  try {
    return extractCorrelationMetadata(storage.getStore()?.metadata);
  } catch {
    return undefined;
  }
}

/** Active `runName` when inside `runWithContext`, else `undefined`. */
export function getCurrentRunName(): string | undefined {
  try {
    return storage.getStore()?.runName;
  } catch {
    return undefined;
  }
}

/**
 * Active step id in this async scope (parent for nested `step()` calls).
 * `undefined` at run root or outside any run.
 */
export function getCurrentStepId(): string | undefined {
  try {
    return storage.getStore()?.currentStepId;
  } catch {
    return undefined;
  }
}

/** Alias of {@link getCurrentStepId} for readability in step instrumentation. */
export function getParentStepId(): string | undefined {
  return getCurrentStepId();
}

/**
 * Nesting depth: `0` at run root, increments by one per nested `runWithStepContext`.
 * Returns `0` outside any run.
 */
export function getCurrentDepth(): number {
  try {
    const d = storage.getStore()?.currentDepth;
    return typeof d === "number" && Number.isFinite(d) ? d : 0;
  } catch {
    return 0;
  }
}

export function hasActiveContext(): boolean {
  try {
    return storage.getStore() !== undefined;
  } catch {
    return false;
  }
}

export function getTraceDirFromContext(): string | undefined {
  try {
    return storage.getStore()?.traceDir;
  } catch {
    return undefined;
  }
}

export function isSilentContext(): boolean {
  try {
    const s = storage.getStore();
    return s ? s.silent : false;
  } catch {
    return false;
  }
}

/** Resolved trace safety settings for the active run (redaction + size bounds). */
export function getTraceSafetyFromContext(): TraceSafetyOptions | undefined {
  try {
    return storage.getStore()?.traceSafety;
  } catch {
    return undefined;
  }
}

/**
 * Runs `fn` with a fresh AgentInspect run context (depth 0, no active step).
 * Propagates sync/async results and rejections; does not swallow user errors.
 */
export function runWithContext<T>(
  context: ExecutionContext,
  fn: () => Promise<T> | T,
  traceSafety: TraceSafetyOptions = resolveTraceSafetyOptions(),
): Promise<T> {
  const runtime: RuntimeExecutionContext = {
    runId: context.runId,
    runName: context.runName,
    traceDir: context.traceDir,
    silent: context.silent,
    metadata: context.metadata,
    traceSafety,
    currentDepth: 0,
  };

  return new Promise((resolve, reject) => {
    storage.run(runtime, () => {
      try {
        Promise.resolve(fn()).then(resolve, reject);
      } catch (e) {
        reject(e);
      }
    });
  });
}

/**
 * Runs `fn` with `stepId` as the active step (incremented depth).
 * If no run is active, runs `fn` without altering async context.
 */
export function runWithStepContext<T>(
  stepId: string,
  fn: () => Promise<T> | T,
): Promise<T> {
  let parent: RuntimeExecutionContext | undefined;
  try {
    parent = storage.getStore();
  } catch {
    parent = undefined;
  }

  if (!parent) {
    return invoke(fn);
  }

  const derived: RuntimeExecutionContext = {
    runId: parent.runId,
    runName: parent.runName,
    traceDir: parent.traceDir,
    silent: parent.silent,
    metadata: parent.metadata,
    traceSafety: parent.traceSafety,
    currentStepId: stepId,
    currentDepth: parent.currentDepth + 1,
  };

  return new Promise((resolve, reject) => {
    storage.run(derived, () => {
      try {
        Promise.resolve(fn()).then(resolve, reject);
      } catch (e) {
        reject(e);
      }
    });
  });
}
