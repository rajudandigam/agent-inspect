import { readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "apps/website/package.json"));
const GithubSluggerModule = require("github-slugger");
const GithubSlugger = GithubSluggerModule.default || GithubSluggerModule;

describe("website docs resolve helpers", () => {
  it("github-slugger matches known Trace Contracts punctuation cases", () => {
    const g = new GithubSlugger();
    expect(g.slug("npm / pnpm")).toBe("npm--pnpm");
    expect(g.slug("A/B test")).toBe("ab-test");
    expect(g.slug("Hello World")).toBe("hello-world");
    expect(g.slug("Hello World")).toBe("hello-world-1");
  });

  it("keeps the raw Tenet UI case study in sync with its manifest source", async () => {
    const { docsManifest, manifestSlugKey } = await import(
      "../apps/website/content/docs-manifest.ts"
    );
    const slug = "case-studies/tenet-ui-mcp";
    const matches = docsManifest.filter(
      (entry) => manifestSlugKey(entry.slug) === slug,
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].source).toBe(`docs/${slug}.md`);
    const source = readFileSync(path.join(root, matches[0].source), "utf8");
    const mirror = readFileSync(
      path.join(root, "apps/website/public/docs", `${slug}.md`),
      "utf8",
    );
    expect(mirror).toBe(source);
    // load-doc strips the H1 only if it starts the body after front matter.
    const { content } = require("gray-matter")(source);
    expect(content).toMatch(/^# /);
    expect(content.match(/^# /gm)).toHaveLength(1);
  });

  it("docs-manifest maps five-minute path and full guide", () => {
    const text = readFileSync(
      path.join(root, "apps/website/content/docs-manifest.ts"),
      "utf8",
    );
    expect(text).toMatch(/FIRST-TRACE-IN-5-MINUTES\.md/);
    expect(text).toMatch(/slug:\s*\["getting-started",\s*"guide"\]/);
    expect(text).toMatch(/GETTING-STARTED\.md/);
  });
});
