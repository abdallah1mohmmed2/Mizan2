const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

function resolveStaticFile(outDir, rawPathname) {
  const root = path.resolve(outDir);
  let decoded = "/";
  try {
    decoded = decodeURIComponent(rawPathname || "/");
  } catch {
    return null;
  }

  // Strip null bytes and normalize separators
  if (decoded.includes("\0")) return null;
  const cleaned = decoded.replace(/\\/g, "/");
  const relative = cleaned.replace(/^\/+/, "");

  const candidates = [];
  if (!relative) {
    candidates.push(path.join(root, "index.html"));
  } else {
    const direct = path.resolve(root, relative);
    candidates.push(direct);
    if (!path.extname(relative)) {
      candidates.push(path.resolve(root, relative, "index.html"));
      candidates.push(path.resolve(root, `${relative}.html`));
    }
  }

  for (const candidate of candidates) {
    // Strict containment check prevents path traversal outside outDir
    if (candidate !== root && !candidate.startsWith(root + path.sep)) {
      return null;
    }
    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) return candidate;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

function createStaticHandler(outDir) {
  const root = path.resolve(outDir);
  const notFoundPath = path.join(root, "404.html");
  const indexPath = path.join(root, "index.html");

  return (req, res) => {
    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");

    if (reqUrl.pathname === "/api/health" || reqUrl.pathname === "/api/health/") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ ok: true, mode: "local-first", platform: "windows-electron" }));
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method Not Allowed");
      return;
    }

    const filePath = resolveStaticFile(root, reqUrl.pathname);
    if (!filePath) {
      const fallback = fs.existsSync(notFoundPath)
        ? notFoundPath
        : fs.existsSync(indexPath)
          ? indexPath
          : null;
      if (fallback && !reqUrl.pathname.startsWith("/_next/")) {
        res.writeHead(fallback === notFoundPath ? 404 : 200, { "Content-Type": "text/html; charset=utf-8" });
        if (req.method === "HEAD") res.end();
        else fs.createReadStream(fallback).pipe(res);
        return;
      }
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const isImmutable = reqUrl.pathname.startsWith("/_next/static/");
    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": isImmutable ? "public, max-age=31536000, immutable" : "no-cache",
      "X-Content-Type-Options": "nosniff",
    });

    if (req.method === "HEAD") {
      res.end();
    } else {
      fs.createReadStream(filePath).pipe(res);
    }
  };
}

function listenOnPort(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.removeListener("listening", onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener("error", onError);
      const addr = server.address();
      resolve(typeof addr === "object" && addr ? addr.port : port);
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, "127.0.0.1");
  });
}

async function startLocalServer(outDir, preferredPort = 47821) {
  const server = http.createServer(createStaticHandler(outDir));
  let port;
  try {
    port = await listenOnPort(server, preferredPort);
  } catch {
    port = await listenOnPort(server, 0);
  }
  return { server, port, url: `http://127.0.0.1:${port}` };
}

module.exports = {
  MIME_TYPES,
  resolveStaticFile,
  createStaticHandler,
  startLocalServer,
};
