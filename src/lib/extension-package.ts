// The Chrome extension shipped with this build: version from its manifest, zip built on demand (cached).
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from "node:fs";
import path from "node:path";
import manifest from "../../extension/manifest.json";
import { createZip, type ZipEntry } from "./zip";
import { isLocalNetworkHost } from "./request-security";

export const EXTENSION_VERSION: string = manifest.version;

// Exact public runtime manifest, not a directory walk: a future .env, backup,
// source map or extra script must not silently enter a downloadable package.
export const EXTENSION_PUBLIC_FILES = [
  "manifest.json", "install-config.json", "popup.html", "popup.js",
  "background.js", "assist.js", "bridge.js", "browser-comment.js", "comment-worker.js",
  "connect.js", "connect-page.js", "content.js", "fbtime.js", "focus.js", "identity.js",
  "overlay.js", "parser.js", "quiet.js", "scrape.js", "selectors.js", "server-route.js", "tab-lifecycle.js",
] as const;

export function extensionFiles(root = path.join(process.cwd(), "extension"), apiBase?: string): ZipEntry[] {
  const out: ZipEntry[] = [];
  for (const name of EXTENSION_PUBLIC_FILES) {
    const full = path.join(root, name);
    if (!lstatSync(full).isFile()) throw new Error("Extension runtime files must be regular files, not symbolic links");
    const fd = openSync(full, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    try {
      if (!fstatSync(fd).isFile()) throw new Error("Invalid extension runtime file");
      out.push({ name: `mybot-extension/${name}`, data: readFileSync(fd) });
    } finally { closeSync(fd); }
  }
  if (apiBase) {
    const url = new URL(apiBase);
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/" || !(url.protocol === "https:" || (url.protocol === "http:" && isLocalNetworkHost(url.host)))) throw new Error("Invalid extension server origin");
    const pattern = `${url.origin}/*`;
    const installConfig = url.protocol === "http:" && isLocalNetworkHost(url.host)
      ? { apiBase: url.origin, localApiBases: [url.origin] }
      : { apiBase: url.origin };
    for (const entry of out) {
      if (entry.name === "mybot-extension/install-config.json") entry.data = Buffer.from(JSON.stringify(installConfig));
      if (entry.name === "mybot-extension/manifest.json") {
        const configured = JSON.parse(entry.data.toString());
        configured.host_permissions = [...new Set([...configured.host_permissions, pattern])];
        const bridge = configured.content_scripts.find((script: { js: string[] }) => script.js.includes("bridge.js"));
        bridge.matches = [...new Set([...bridge.matches, pattern])];
        entry.data = Buffer.from(JSON.stringify(configured, null, 2));
      }
    }
  }
  return out;
}

let cached: Buffer | null = null;
let cachedOrigin: string | undefined;

export function extensionZip(apiBase?: string) {
  if (!cached || cachedOrigin !== apiBase) {
    cached = createZip(extensionFiles(undefined, apiBase));
    cachedOrigin = apiBase;
  }
  return cached;
}
