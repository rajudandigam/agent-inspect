#!/usr/bin/env node
import {
  createFixtureRunner,
  defineTarget,
  HarnessTargetNotFoundError,
} from "@agent-inspect/harness";

const invalid = process.argv.includes("--invalid-target");

const runner = createFixtureRunner({
  name: "readme-harness",
  trace: { mode: "off" },
  targets: {
    chat: defineTarget({
      resolve: () => ({
        run: (input) => `echo:${input.text}`,
      }),
      invoke: (target, input) => target.run(input),
    }),
  },
});

try {
  const output = await runner.runTarget(invalid ? "missing" : "chat", { text: "hello" });
  console.log(JSON.stringify({ ok: true, output }));
} catch (error) {
  if (error instanceof HarnessTargetNotFoundError) {
    console.log(JSON.stringify({ ok: false, code: error.code, targetName: error.targetName }));
    process.exitCode = 1;
  } else {
    throw error;
  }
}
