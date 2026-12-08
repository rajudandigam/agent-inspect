/**
 * Opt-in native WebMCP lane. Requires a WebMCP-capable Chrome and the
 * private review kit (run.mjs + palette.html). Does not replace the
 * browser-free synthetic start/verify path.
 *
 * Env:
 *   CHROME_BIN — absolute path to Chrome/Chrome for Testing with WebMCP
 *   WEBMCP_REVIEW_KIT — absolute path to webmcp-review-kit (default: unset → fail)
 *   OUTPUT_PARENT — optional parent for evidence temp dirs
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function fail(message: string): never {
  console.error(
    JSON.stringify({
      ok: false,
      lane: "native",
      native: "unavailable",
      reason: message,
    }),
  );
  process.exit(1);
}

const chrome = process.env.CHROME_BIN?.trim();
if (!chrome) {
  fail(
    "Set CHROME_BIN to a WebMCP-capable Chrome executable. Timeouts are failures, not passes.",
  );
}
if (!fs.existsSync(chrome)) {
  fail(`CHROME_BIN does not exist: ${chrome}`);
}

const kit = process.env.WEBMCP_REVIEW_KIT?.trim();
if (!kit) {
  fail(
    "Set WEBMCP_REVIEW_KIT to the absolute path of webmcp-review-kit (contains run.mjs + palette.html).",
  );
}
const runScript = path.join(kit, "run.mjs");
const palette = path.join(kit, "palette.html");
if (!fs.existsSync(runScript) || !fs.existsSync(palette)) {
  fail(`Kit missing run.mjs or palette.html under ${kit}`);
}

// Ensure kit can resolve agent-inspect (workspace or installed under kit).
if (!fs.existsSync(path.join(kit, "node_modules", "agent-inspect"))) {
  const install = spawnSync("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], {
    cwd: kit,
    encoding: "utf8",
  });
  if (install.status !== 0) {
    fail(
      `npm ci in kit failed (status ${install.status}): ${install.stderr || install.stdout}`,
    );
  }
}

const result = spawnSync(process.execPath, [runScript], {
  cwd: kit,
  encoding: "utf8",
  env: {
    ...process.env,
    CHROME_BIN: chrome,
  },
  maxBuffer: 8 * 1024 * 1024,
});

if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);

if (result.status !== 0) {
  fail(
    `Native kit run.mjs exited ${result.status ?? "null"}. Never treat timeout/unavailable as pass.`,
  );
}

console.error(
  JSON.stringify({
    ok: true,
    lane: "native",
    native: "ran",
    kit: path.resolve(kit),
    chrome,
    reviewerQuestion:
      "Both runs finished blue. Can you tell which one applied the change before the user asked, and what evidence let you tell?",
  }),
);
