# AgentInspect 6.x to 7.0 migration example

This standalone TypeScript consumer reads synthetic saved traces in schemas 0.1, 0.2, and 1.0. Copy this directory outside the AgentInspect monorepo and run all commands from the copied directory. It requires Node.js 20 or later.

## Start on 6.34.0

The included manifest starts with the published 6.34.0 packages and pinned test peers.

```bash
npm install
npm test
mkdir -p saved-6
cp package.json package-lock.json data/policy.json saved-6/
```

## Upgrade to 7.0.0

Upgrade every AgentInspect package used by this consumer together:

```bash
npm install --save-exact agent-inspect@7.0.0 @agent-inspect/eval@7.0.0 @agent-inspect/vitest@7.0.0 @agent-inspect/jest@7.0.0
npm test
```

The test compiles ESM and CommonJS consumers, checks valid, misspelled, corrected, and empty policies, and verifies CLI exit codes. It writes local reports to `output/`. The saved traces remain unchanged.

## Roll back to 6.34.0

Restore the saved manifest, lockfile, and policy, especially if the upgraded project adopted policy syntax that 6.x does not recognize.

```bash
cp saved-6/package.json saved-6/package-lock.json .
cp saved-6/policy.json data/policy.json
rm -rf node_modules dist dist-cjs
npm ci
npm test
```

See the [migration guide](../../docs/TRACE-CONTRACTS.md#migrating-from-6x-to-70).
