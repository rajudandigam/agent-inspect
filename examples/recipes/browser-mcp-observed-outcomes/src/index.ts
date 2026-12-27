/**
 * Browser/MCP observed-outcome recipe — identity, precondition, and effect matrix.
 *
 * Synthetic in-memory only. Does not prove an independent browser channel or
 * real MCP delivery. Tool-reported success is separate from observed effect.
 *
 * Resource binding contribution context: achiya-automation (permitted credit).
 */
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { inspectRun, observeOutcome, step } from "agent-inspect";
import { redactUrlString } from "../../../../packages/core/src/safety/url-redaction.js";
import {
  evaluateScenario,
  type CaseResult,
  type Page,
  type ScenarioInput,
} from "./evaluate.js";
import {
  OM_WAIT_SCENARIOS,
  runWaitScenario,
  type WaitObservation,
} from "./wait-diagnostics.js";
import { verifySavedAttemptWaits } from "./verify-saved.js";

const URL_REDACTION_OPTS = {
  sensitiveKeys: ["token", "key", "password", "secret", "authorization"],
  isSensitiveValue: (value: string) =>
    /^(sk-|Bearer\s)/i.test(value) || value.length >= 24,
  maskPathIds: true,
  replacement: "[REDACTED]",
  idPlaceholder: "[id]",
} as const;

type AttemptRecord = {
  attemptId: string;
  operationId: string;
  retryOf?: string;
  locator: {
    role: string;
    matchCount: number;
    frame: string;
    shadow: boolean;
    ready: boolean;
    waitBudgetMs: number;
  };
  errorClass?: string;
  toolStatus: "success" | "error";
  observedTransition?: { from: Page; to: Page };
  routeTemplate: string;
};

function compareAttempts(a1: AttemptRecord, a2: AttemptRecord): {
  sameOperation: boolean;
  retryLinked: boolean;
  a1Failed: boolean;
  a2Passed: boolean;
  summary: string;
} {
  const sameOperation = a1.operationId === a2.operationId;
  const retryLinked = a2.retryOf === a1.attemptId;
  const a1Failed =
    a1.toolStatus === "error" && a1.locator.matchCount === 0 && !a1.locator.ready;
  const a2Passed =
    a2.toolStatus === "success" &&
    a2.locator.matchCount === 1 &&
    a2.locator.ready &&
    a2.observedTransition?.from === "cart" &&
    a2.observedTransition?.to === "checkout";
  return {
    sameOperation,
    retryLinked,
    a1Failed,
    a2Passed,
    summary: `op=${a1.operationId} a1=${a1.attemptId}(${a1.errorClass ?? "none"})→a2=${a2.attemptId} retryOf=${a2.retryOf ?? "none"}`,
  };
}

function demoUrlRedaction(): Array<{
  input: string;
  output: string;
  credentialRedacted: boolean;
  identifiersMasked: boolean;
}> {
  const samples = [
    "https://shop.example/checkout?token=sekrit-query-token",
    "https://user:pass@shop.example/orders/12345",
    "https://shop.example/orders/user_9f3c2a1b0d4e5f678901/checkout",
  ];
  return samples.map((input) => {
    const r = redactUrlString(input, URL_REDACTION_OPTS);
    return {
      input,
      output: r.value,
      credentialRedacted: r.credentialRedacted,
      identifiersMasked: r.identifiersMasked,
    };
  });
}

const silent = process.env.AGENT_INSPECT_SILENT === "true";
const traceDir = path.join(process.cwd(), ".agent-inspect-runs");
const tabA = "browser://fixture/tab-A";
const tabB = "browser://fixture/tab-B";

function resource(id: string, page: Page) {
  return { id, state: { page } };
}

const scenarios: ScenarioInput[] = [
  {
    id: "valid-transition",
    intendedResourceId: tabA,
    observerResource: resource(tabA, "cart"),
    startPage: "cart",
    mutateIntendedTo: "checkout",
    mutateObserverTo: null,
    toolStatus: "success",
    observerMode: "ok",
    expectedStart: "cart",
    expectedAfter: "checkout",
  },
  {
    id: "wrong-tab-binding-only",
    intendedResourceId: tabA,
    observerResource: resource(tabB, "cart"),
    startPage: "cart",
    mutateIntendedTo: "checkout",
    mutateObserverTo: "checkout",
    toolStatus: "success",
    observerMode: "ok",
    expectedStart: "cart",
    expectedAfter: "checkout",
  },
  {
    id: "forged-caller-label",
    intendedResourceId: tabA,
    observerResource: resource(tabB, "cart"),
    callerObservedLabel: tabA,
    startPage: "cart",
    mutateIntendedTo: "checkout",
    mutateObserverTo: "checkout",
    toolStatus: "success",
    observerMode: "ok",
    expectedStart: "cart",
    expectedAfter: "checkout",
  },
  {
    id: "wrong-binding-incomplete-window",
    intendedResourceId: tabA,
    observerResource: resource(tabB, "cart"),
    startPage: "cart",
    mutateIntendedTo: "checkout",
    mutateObserverTo: "checkout",
    toolStatus: "success",
    observerMode: "incomplete",
    expectedStart: "cart",
    expectedAfter: "checkout",
  },
  {
    id: "observer-missing",
    intendedResourceId: tabA,
    observerResource: null,
    startPage: "cart",
    mutateIntendedTo: "checkout",
    mutateObserverTo: null,
    toolStatus: "success",
    observerMode: "missing",
    expectedStart: "cart",
    expectedAfter: "checkout",
  },
  {
    id: "tool-success-no-effect",
    intendedResourceId: tabA,
    observerResource: resource(tabA, "cart"),
    startPage: "cart",
    mutateIntendedTo: null,
    mutateObserverTo: null,
    toolStatus: "success",
    observerMode: "ok",
    expectedStart: "cart",
    expectedAfter: "checkout",
  },
  {
    id: "invalid-start",
    intendedResourceId: tabA,
    observerResource: resource(tabA, "checkout"),
    startPage: "checkout",
    mutateIntendedTo: "checkout",
    mutateObserverTo: null,
    toolStatus: "success",
    observerMode: "ok",
    expectedStart: "cart",
    expectedAfter: "checkout",
  },
];

const results: CaseResult[] = [];
const ablation = evaluateScenario(
  scenarios.find((s) => s.id === "wrong-tab-binding-only")!,
  { skipResourceBindingAssertion: true },
);

/** Retained wait facts from the comparison step — printed later, not re-run. */
let retainedWaitObservations: Record<string, WaitObservation> | null = null;

await inspectRun(
  "browser-mcp-observed-outcome-matrix",
  async () => {
    for (const scenario of scenarios) {
      await step.tool(`browser.scenario.${scenario.id}`, async () => {
        const result = evaluateScenario(scenario);
        results.push(result);
        const outcomeStatus =
          result.gate === "passed"
            ? "passed"
            : result.gate === "unknown"
              ? "unknown"
              : "failed";
        await observeOutcome(`checkoutTransition.${scenario.id}`, {
          expectation: `Scenario ${scenario.id}: bound resource transition cart→checkout`,
          status: outcomeStatus,
          method: "snapshot",
          actual: {
            intendedResourceId: scenario.intendedResourceId,
            observedResourceId: scenario.observerResource?.id ?? null,
            callerObservedLabel: scenario.callerObservedLabel ?? null,
            precondition: result.precondition,
            resourceBinding: result.resourceBinding,
            postcondition: result.postcondition,
            gate: result.gate,
          },
          evidence: {
            toolStatus: result.toolStatus,
            observerBoundary: "injected-snapshot",
            simulation: "in-memory-same-process",
            note: result.note,
          },
        });
        return { status: result.toolStatus, gate: result.gate };
      });
    }

    await step("om-attempt-comparison", async () => {
      // Execute two controlled in-memory action attempts (not predefined AttemptRecords).
      type LocState = {
        matchCount: number;
        ready: boolean;
        page: Page;
      };
      const loc: LocState = { matchCount: 0, ready: false, page: "cart" };
      const routeTemplate = "/orders/:id";
      const waitBudgetMs = 100;

      const a1 = await step(
        "browser.click",
        async (): Promise<AttemptRecord> => {
          const record: AttemptRecord = {
            attemptId: "a1",
            operationId: "op_checkout_click",
            locator: {
              role: "button",
              matchCount: loc.matchCount,
              frame: "main",
              shadow: false,
              ready: loc.ready,
              waitBudgetMs,
            },
            errorClass: "LocatorNotFound",
            toolStatus: "error",
            routeTemplate,
          };
          if (loc.matchCount === 0 || !loc.ready) {
            const err = new Error("LocatorNotFound");
            (err as Error & { attempt: AttemptRecord }).attempt = record;
            throw err;
          }
          return record;
        },
        {
          type: "tool",
          metadata: {
            toolName: "browser.click",
            operationId: "op_checkout_click",
            attemptId: "a1",
            attemptNumber: 1,
          },
        },
      ).catch((error: Error & { attempt?: AttemptRecord }) => {
        if (!error.attempt) throw error;
        return error.attempt;
      });

      // Controlled readiness transition before retry (synthetic page, not a real browser).
      loc.matchCount = 1;
      loc.ready = true;

      const a2 = await step(
        "browser.click",
        async (): Promise<AttemptRecord> => {
          const from = loc.page;
          loc.page = "checkout";
          return {
            attemptId: "a2",
            operationId: "op_checkout_click",
            retryOf: "a1",
            locator: {
              role: "button",
              matchCount: loc.matchCount,
              frame: "main",
              shadow: false,
              ready: loc.ready,
              waitBudgetMs,
            },
            toolStatus: "success",
            observedTransition: { from, to: loc.page },
            routeTemplate,
          };
        },
        {
          type: "tool",
          metadata: {
            toolName: "browser.click",
            operationId: "op_checkout_click",
            attemptId: "a2",
            attemptNumber: 2,
            retryOf: "a1",
          },
        },
      );

      const cmp = compareAttempts(a1, a2);

      // Bounded wait/readiness facts from an injected clock (not LocatorNotFound→overlay).
      const waitObservations: Record<string, WaitObservation> = {};
      for (const scenario of OM_WAIT_SCENARIOS) {
        const observation = runWaitScenario(scenario);
        waitObservations[scenario.id] = observation;
        await observeOutcome(`om.wait.${scenario.id}`, {
          expectation: `synthetic wait scenario ${scenario.id} records bounded readiness facts`,
          status:
            observation.stopReason === "unknown-readiness" &&
            observation.ready === "unknown"
              ? "unknown"
              : observation.ready === true ||
                  observation.stopReason === "known-not-ready" ||
                  observation.stopReason === "budget-exhausted" ||
                  observation.stopReason === "completed-before-budget"
                ? "passed"
                : "failed",
          method: "custom",
          actual: observation,
          evidence: {
            clock: observation.clock,
            scenarioId: scenario.id,
            note: "Injected synthetic schedule; not a live browser/Playwright wait",
          },
        });
      }

      // Per-attempt wait/readiness facts bound to a1/a2 (N4 / Om). Scenario
      // matrix remains separate; unknown when a fact is unavailable.
      const a1Wait: WaitObservation = {
        clock: "injected-synthetic",
        documentLoading: "unknown",
        inFlight: "unknown",
        obstruction: "unknown",
        elapsedMs: a1.locator.waitBudgetMs,
        budgetMs: a1.locator.waitBudgetMs,
        remainingMs: 0,
        stopReason: "known-not-ready",
        ready: a1.locator.ready,
      };
      const a2Wait: WaitObservation = {
        clock: "injected-synthetic",
        documentLoading: "complete",
        inFlight: "none",
        obstruction: "none",
        elapsedMs: Math.min(25, a2.locator.waitBudgetMs),
        budgetMs: a2.locator.waitBudgetMs,
        remainingMs: Math.max(0, a2.locator.waitBudgetMs - 25),
        stopReason: "ready",
        ready: a2.locator.ready,
      };
      const attemptBoundWaits = {
        a1: { ...a1Wait },
        a2: { ...a2Wait },
      };

      await observeOutcome("om.attemptComparison", {
        expectation: "failed a1 then successful a2 with retryOf and observed transition",
        status:
          cmp.sameOperation && cmp.retryLinked && cmp.a1Failed && cmp.a2Passed
            ? "passed"
            : "failed",
        method: "custom",
        actual: {
          a1: {
            attemptId: a1.attemptId,
            matchCount: a1.locator.matchCount,
            ready: a1.locator.ready,
            errorClass: a1.errorClass,
            frame: a1.locator.frame,
            shadow: a1.locator.shadow,
            waitBudgetMs: a1.locator.waitBudgetMs,
            wait: a1Wait,
            note: "LocatorNotFound is not evidence of overlay/obstruction",
          },
          a2: {
            attemptId: a2.attemptId,
            retryOf: a2.retryOf,
            matchCount: a2.locator.matchCount,
            ready: a2.locator.ready,
            observedTransition: a2.observedTransition,
            wait: a2Wait,
          },
          comparison: cmp,
          waitObservations,
          attemptBoundWaits,
        },
        evidence: {
          routeTemplate: a2.routeTemplate,
          simulation: "executed-in-memory-locator-attempts",
          note: "Controlled synthetic page/locator; not a claim a real browser supplied these values",
        },
      });
      retainedWaitObservations = waitObservations;
      return { cmp, waitObservations, attemptBoundWaits };
    });
  },
  { silent, traceDir, metadata: { recipe: "browser-mcp-observed-outcomes" } },
);

console.log("browser-observed-outcome-matrix:");
console.log(
  "  note: synthetic in-memory observer; not real browser/MCP delivery",
);
console.log(
  "  credit: resource-binding counterexample context from achiya-automation",
);
for (const result of results) {
  console.log(
    `  ${result.id}: gate=${result.gate} precondition=${result.precondition} resource=${result.resourceBinding} postcondition=${result.postcondition} tool=${result.toolStatus}`,
  );
  console.log(`    note: ${result.note}`);
}
console.log(
  `  ablation wrong-tab-binding-only (skip binding): gate=${ablation.gate} precondition=${ablation.precondition} resource=${ablation.resourceBinding} postcondition=${ablation.postcondition}`,
);
console.log(
  `classes: ${results.map((result) => `${result.id}:${result.gate}`).join(",")}`,
);

console.log("om-attempt-comparison:");
console.log(
  "  a1: LocatorNotFound matchCount=0 ready=false waitBudgetMs=100 (LocatorNotFound≠overlay)",
);
console.log(
  "  a2: retryOf=a1 matchCount=1 ready=true observed cart→checkout routeTemplate=/orders/:id",
);
console.log(
  "  attempt-bound waits: a1 stop=known-not-ready a2 stop=ready (injected clock; not live browser)",
);

{
  let reopen;
  try {
    reopen = verifySavedAttemptWaits(traceDir);
  } catch (error) {
    throw new Error(
      `om attempt-bound wait reopen threw: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!reopen.ok) {
    throw new Error(`om attempt-bound wait reopen failed: ${reopen.detail}`);
  }
  console.log(`om-attempt-bound-wait-reopen: ok detail=${reopen.detail}`);
  console.log(
    `  a1: elapsed=${reopen.a1?.elapsedMs} remaining=${reopen.a1?.remainingMs} ready=${reopen.a1?.ready} stop=${reopen.a1?.stopReason}`,
  );
  console.log(
    `  a2: elapsed=${reopen.a2?.elapsedMs} remaining=${reopen.a2?.remainingMs} ready=${reopen.a2?.ready} stop=${reopen.a2?.stopReason}`,
  );
}

{
  // Print retained waitObservations from the executed comparison step (do not re-run).
  if (!retainedWaitObservations) {
    throw new Error("waitObservations were not retained from om-attempt-comparison");
  }
  console.log("om-wait-diagnostics: clock=injected-synthetic retained=true");
  console.log(
    "  note: ready/stop describe observation completion only; not business-effect success",
  );
  for (const scenario of OM_WAIT_SCENARIOS) {
    const o = retainedWaitObservations[scenario.id];
    if (!o) {
      throw new Error(`missing retained waitObservation for ${scenario.id}`);
    }
    console.log(
      `  ${scenario.id}: ready=${o.ready} doc=${o.documentLoading} inFlight=${o.inFlight} obstruction=${o.obstruction} elapsed=${o.elapsedMs}ms budget=${o.budgetMs}ms remaining=${o.remainingMs}ms stop=${o.stopReason}`,
    );
    if (o.elapsedMs === o.budgetMs && o.stopReason === "completed-before-budget") {
      throw new Error("elapsed must not be hardcoded equal to budget for early completion");
    }
    if (
      o.stopReason === "completed-before-budget" &&
      !(o.elapsedMs < o.budgetMs && o.ready === true)
    ) {
      throw new Error("completed-before-budget requires ready with elapsed < budget");
    }
    if (o.stopReason === "budget-exhausted" && o.remainingMs !== 0) {
      throw new Error("budget-exhausted requires remainingMs=0");
    }
    if (scenario.id === "ready-after-budget") {
      if (o.ready === true) {
        throw new Error("ready-after-budget must not report ready from beyond-budget ticks");
      }
      if (o.stopReason !== "budget-exhausted") {
        throw new Error("ready-after-budget must stop with budget-exhausted");
      }
    }
  }
}

console.log("url-redaction-controls:");
for (const row of demoUrlRedaction()) {
  console.log(
    `  ${row.input} -> ${row.output} (credentials=${row.credentialRedacted} ids=${row.identifiersMasked})`,
  );
}

const wrong = results.find((r) => r.id === "wrong-tab-binding-only");
if (
  !wrong ||
  wrong.resourceBinding !== "failed" ||
  wrong.precondition !== "passed" ||
  wrong.postcondition !== "passed" ||
  wrong.gate !== "failed"
) {
  throw new Error(
    "wrong-tab-binding-only must fail only resource binding while pre/post pass",
  );
}
if (ablation.gate !== "passed" || ablation.resourceBinding !== "skipped") {
  throw new Error("test-only ablation must pass when binding assertion is skipped");
}
const forged = results.find((r) => r.id === "forged-caller-label");
if (!forged || forged.resourceBinding !== "failed" || forged.gate !== "failed") {
  throw new Error("forged caller label must not satisfy resource binding");
}
const incomplete = results.find((r) => r.id === "wrong-binding-incomplete-window");
if (
  !incomplete ||
  incomplete.resourceBinding !== "failed" ||
  incomplete.postcondition !== "unknown" ||
  incomplete.gate !== "failed"
) {
  throw new Error(
    "wrong binding + incomplete window must retain binding failure and unknown postcondition",
  );
}

function newestTraceFile(dir: string): string {
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".jsonl"))
    .map((name) => path.join(dir, name));
  files.sort((a, b) => {
    const delta = statSync(b).mtimeMs - statSync(a).mtimeMs;
    return delta !== 0 ? delta : b.localeCompare(a);
  });
  const latest = files[0];
  if (!latest) throw new Error("missing saved JSONL for F5 tampers");
  return latest;
}

function rewriteJsonl(
  source: string,
  dest: string,
  mutate: (events: Array<Record<string, unknown>>) => Array<Record<string, unknown>>,
): void {
  const events = readFileSync(source, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  writeFileSync(
    dest,
    `${mutate(events)
      .map((event) => JSON.stringify(event))
      .join("\n")}\n`,
  );
}

{
  const source = newestTraceFile(traceDir);
  const tamperRoot = path.join(traceDir, "f5-tampers");
  rmSync(tamperRoot, { recursive: true, force: true });
  mkdirSync(tamperRoot, { recursive: true });

  const tampers: Array<{ id: string; file: string }> = [];

  const wrongAttempt = path.join(tamperRoot, "wrong-attempt.jsonl");
  rewriteJsonl(source, wrongAttempt, (events) =>
    events.map((event) => {
      if (event.event === "outcome_observed" && event.name === "om.attemptComparison") {
        const actual = { ...(event.actual as Record<string, unknown>) };
        actual.a1 = {
          ...((actual.a1 as Record<string, unknown>) ?? {}),
          attemptId: "a9",
        };
        return { ...event, actual };
      }
      return event;
    }),
  );
  tampers.push({ id: "wrong-attempt", file: wrongAttempt });

  const wrongRun = path.join(tamperRoot, "wrong-run.jsonl");
  rewriteJsonl(source, wrongRun, (events) =>
    events.map((event) =>
      event.event === "outcome_observed" && event.name === "om.attemptComparison"
        ? { ...event, runId: "run_foreign_other" }
        : event,
    ),
  );
  tampers.push({ id: "wrong-run", file: wrongRun });

  const negativeTime = path.join(tamperRoot, "negative-time.jsonl");
  rewriteJsonl(source, negativeTime, (events) =>
    events.map((event) => {
      if (event.event === "outcome_observed" && event.name === "om.attemptComparison") {
        const actual = { ...(event.actual as Record<string, unknown>) };
        const a2 = { ...((actual.a2 as Record<string, unknown>) ?? {}) };
        a2.wait = {
          ...((a2.wait as Record<string, unknown>) ?? {}),
          elapsedMs: -5,
        };
        actual.a2 = a2;
        return { ...event, actual };
      }
      return event;
    }),
  );
  tampers.push({ id: "negative-time", file: negativeTime });

  const incomparableTime = path.join(tamperRoot, "incomparable-time.jsonl");
  rewriteJsonl(source, incomparableTime, (events) =>
    events.map((event) => {
      if (event.event === "outcome_observed" && event.name === "om.attemptComparison") {
        const actual = { ...(event.actual as Record<string, unknown>) };
        const a2 = { ...((actual.a2 as Record<string, unknown>) ?? {}) };
        a2.wait = {
          ...((a2.wait as Record<string, unknown>) ?? {}),
          remainingMs: 999,
        };
        actual.a2 = a2;
        return { ...event, actual };
      }
      return event;
    }),
  );
  tampers.push({ id: "incomparable-time", file: incomparableTime });

  const summaryOnly = path.join(tamperRoot, "summary-only.jsonl");
  rewriteJsonl(source, summaryOnly, (events) =>
    events.filter((event) => {
      if (
        event.event === "outcome_observed" &&
        typeof event.name === "string" &&
        event.name.startsWith("om.wait.")
      ) {
        return false;
      }
      if (
        (event.event === "step_started" || event.event === "step_completed") &&
        (event.name === "browser.click" ||
          typeof (event.metadata as Record<string, unknown> | undefined)?.attemptId ===
            "string")
      ) {
        return false;
      }
      return true;
    }),
  );
  tampers.push({ id: "summary-only", file: summaryOnly });

  const malformed = path.join(tamperRoot, "malformed-jsonl.jsonl");
  copyFileSync(source, malformed);
  writeFileSync(malformed, `${readFileSync(malformed, "utf8")}{not-json\n`);
  tampers.push({ id: "malformed-jsonl", file: malformed });

  for (const tamper of tampers) {
    let verdict;
    try {
      verdict = verifySavedAttemptWaits(tamper.file);
    } catch (error) {
      throw new Error(
        `tamper ${tamper.id} threw: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (verdict.ok) {
      throw new Error(`tamper ${tamper.id} unexpectedly verified: ${verdict.detail}`);
    }
    console.log(`tamper-control: ${tamper.id} rejected as expected`);
  }

  if (!verifySavedAttemptWaits(source).ok) {
    throw new Error("original saved trace failed after F5 tampers");
  }
}
