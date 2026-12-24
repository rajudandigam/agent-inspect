import { runCircuits, type CircuitTraceEvent } from "@agent-inspect/circuit";

const repeats = process.argv.includes("--over-threshold") ? 4 : 3;
const events: CircuitTraceEvent[] = Array.from({ length: repeats }, (_, index) => ({
  eventId: `lookup-${index}`,
  name: "tool:lookup",
  kind: "tool",
  attributes: { toolName: "lookup", arguments: { q: "policy" } },
}));

const result = runCircuits(events, {
  rules: ["circuit.same-tool-repetition"],
  sameToolRepetition: { maxRepeats: 3 },
});

console.log(
  JSON.stringify({
    ok: result.ok,
    repeats,
    open: result.results.filter((item) => item.status === "open").map((item) => item.ruleId),
  }),
);

if (!result.ok) {
  process.exitCode = 1;
}
