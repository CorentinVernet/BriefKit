#!/usr/bin/env node
/**
 * Local development server (never deployed).
 *
 *   node tools/serve.mjs 8000
 *
 * ES modules and fetch() do not work over file://, so the site needs a real HTTP
 * origin. This one uses the Node.js standard library only, serves the repository
 * root, and never touches the network.
 */

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const PORT = Number(process.argv[2]) || 8000;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".pdf": "application/pdf"
};

/** Refuses any path that escapes the repository. */
function resolvePath(urlPath) {
  const clean = decodeURIComponent(urlPath.split("?")[0]).replace(/^\/+/, "");
  const full = path.resolve(ROOT, clean);
  if (!full.startsWith(path.resolve(ROOT))) {
    return null;
  }
  return full;
}

const server = createServer(async (request, response) => {
  let target = resolvePath(request.url ?? "/");
  if (!target) {
    response.writeHead(403).end("Forbidden");
    return;
  }

  try {
    const info = await stat(target);
    if (info.isDirectory()) {
      target = path.join(target, "index.html");
    }
  } catch {
    // Cloudflare's html_handling serves /legal from legal.html; mirror that
    // locally so extensionless links work the same way in development.
    if (!path.extname(target)) {
      try {
        const info = await stat(`${target}.html`);
        if (info.isFile()) {
          target = `${target}.html`;
        }
      } catch {
        // Fall through to the 404 page below.
      }
    }
  }

  try {
    const body = await readFile(target);
    const type = TYPES[path.extname(target).toLowerCase()] ?? "application/octet-stream";
    response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
    response.end(body);
  } catch {
    try {
      const body = await readFile(path.join(ROOT, "404.html"));
      response.writeHead(404, { "Content-Type": TYPES[".html"] });
      response.end(body);
    } catch {
      response.writeHead(404, { "Content-Type": TYPES[".txt"] }).end("Not found");
    }
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`BriefKit: http://127.0.0.1:${PORT}/`);
  console.log("Development only. No request leaves this machine.");
});
