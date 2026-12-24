// Minimal static server for local visual checks. Not part of the app build.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const ROOT = process.cwd();
const PORT = Number(process.env.PORT || 4173);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json"
};

createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  const pathname = url.pathname === "/" ? "/index.html" : url.pathname;

  // /preview serves the dashboard with sample data instead of the auth-gated
  // controller, so layout and dark mode can be inspected without a login.
  if (pathname === "/preview") {
    const html = await readFile(join(ROOT, "index.html"), "utf8");
    const body = html.replace(
      /<script type="module" src="\.\/js\/controllers\/dashboard-controller\.js"><\/script>/,
      `<script type="module" src="./scripts/preview-dashboard.js"></script>`
    );
    res.writeHead(200, { "content-type": TYPES[".html"] });
    res.end(body);
    return;
  }

  const filePath = join(ROOT, normalize(pathname).replace(/^(\.\.[/\\])+/, ""));

  try {
    const body = await readFile(filePath);
    res.writeHead(200, { "content-type": TYPES[extname(filePath)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("not found");
  }
}).listen(PORT, () => console.log(`serving ${ROOT} on http://localhost:${PORT}`));
