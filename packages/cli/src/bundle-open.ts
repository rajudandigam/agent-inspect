import { access, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { verifyEvidenceDirectory } from "@agent-inspect/core/advanced";

import { openInDefaultBrowser } from "./browser-open.js";

const EVIDENCE_HTML_FILENAME = "evidence.html";

export interface BundleOpenCommandOptions {
  json?: boolean;
  skipVerify?: boolean;
}

function writeJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function isRegularFile(target: string): Promise<boolean> {
  try {
    return (await stat(target)).isFile();
  } catch {
    return false;
  }
}

async function resolveHtmlPath(root: string): Promise<string> {
  if (root.toLowerCase().endsWith(".html") && (await isRegularFile(root))) {
    return root;
  }

  const defaultHtml = path.join(root, EVIDENCE_HTML_FILENAME);
  if (await isRegularFile(defaultHtml)) {
    return defaultHtml;
  }

  const htmlFiles: string[] = [];
  try {
    const names = await readdir(root);
    for (const name of names.sort((a, b) => a.localeCompare(b))) {
      if (!name.toLowerCase().endsWith(".html")) continue;
      const candidate = path.join(root, name);
      if (await isRegularFile(candidate)) {
        htmlFiles.push(candidate);
      }
    }
  } catch {
    // Directory listing failure is reported as a missing HTML file below.
  }

  if (htmlFiles.length === 1 && htmlFiles[0] !== undefined) {
    return htmlFiles[0];
  }
  if (htmlFiles.length > 1) {
    throw new Error(
      `Multiple HTML files found under ${root}. Pass the specific .html path.`,
    );
  }
  throw new Error(
    `No Evidence HTML found under ${root}. Pass a bundle directory or .html path.`,
  );
}

/**
 * `agent-inspect bundle open <path>` — verify then open local Evidence HTML (no network).
 */
export async function bundleOpenCommand(
  targetPath: string,
  options: BundleOpenCommandOptions = {},
): Promise<void> {
  const root = path.resolve(targetPath.trim() || ".");
  try {
    await access(root);
  } catch {
    const message = `Evidence path not found: ${root}`;
    if (options.json) {
      console.log(writeJson({ ok: false, error: message }).trimEnd());
    } else {
      console.error(`[AgentInspect] ${message}`);
    }
    process.exitCode = 1;
    return;
  }

  let verifyRoot = root;
  let explicitHtmlPath: string | undefined;
  try {
    const info = await stat(root);
    if (info.isFile() && root.toLowerCase().endsWith(".html")) {
      verifyRoot = path.dirname(root);
      explicitHtmlPath = root;
    }
  } catch {
    // handled above
  }

  if (options.skipVerify !== true) {
    const result = await verifyEvidenceDirectory(verifyRoot, {
      unexpectedFiles: "fail",
    });
    if (!result.ok) {
      if (options.json) {
        console.log(
          writeJson({
            ok: false,
            error: "Evidence verify failed",
            root: result.root,
            issues: result.issues,
          }).trimEnd(),
        );
      } else {
        console.error(`Evidence verify: fail (${result.issues.length} issue(s))`);
        for (const issue of result.issues) {
          console.error(`- [${issue.severity}] ${issue.code}: ${issue.message}`);
        }
        console.error("Fix integrity issues or pass --skip-verify (not recommended).");
      }
      process.exitCode = 1;
      return;
    }
  }

  let htmlPath: string;
  try {
    htmlPath = explicitHtmlPath ?? (await resolveHtmlPath(root));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (options.json) {
      console.log(writeJson({ ok: false, error: message }).trimEnd());
    } else {
      console.error(`[AgentInspect] ${message}`);
    }
    process.exitCode = 1;
    return;
  }

  // Touch manifest when present so open stays evidence-aware without network.
  try {
    await readFile(path.join(path.dirname(htmlPath), "evidence.json"), "utf-8");
  } catch {
    // html-only open still allowed after verify when sidecar exists elsewhere
  }

  const fileUrl = pathToFileURL(htmlPath).href;
  const opened = await openInDefaultBrowser(fileUrl);
  if (options.json) {
    console.log(
      writeJson({
        ok: opened.ok,
        path: htmlPath,
        opened: opened.ok,
        detail: opened.ok ? fileUrl : `${opened.detail ?? "unknown error"}; open manually: ${fileUrl}`,
      }).trimEnd(),
    );
  } else if (opened.ok) {
    console.log(`Opened local Evidence: ${htmlPath}`);
    console.log(`URL: ${fileUrl}`);
  } else {
    console.error(`[AgentInspect] Could not open browser automatically.`);
    console.error(`Open this file locally: ${htmlPath}`);
    console.error(`${opened.detail ?? "unknown error"}; open manually: ${fileUrl}`);
  }

  if (!opened.ok) {
    process.exitCode = 0; // artifact is valid; open failure is non-fatal
  }
}
