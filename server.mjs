import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { mailStatus, sendTicketEmail } from "./lib/mail.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 8787);

function loadEnv(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] == null) process.env[key] = value;
  }
}

loadEnv(resolve(root, ".env"));

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp"
};

function send(res, status, body, headers = {}) {
  const payload = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": typeof body === "string" || Buffer.isBuffer(body) ? "text/plain; charset=utf-8" : "application/json; charset=utf-8",
    ...headers
  });
  res.end(payload);
}

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function readBody(req, limit) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error("Email is too large to send."), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolveBody(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function filePath(pathname) {
  if (pathname.includes("\0") || pathname.includes("..")) return null;
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  if (rel === ".env" || rel.startsWith(".env")) return null;
  const full = resolve(root, rel);
  if (full !== root && !full.startsWith(root + sep)) return null;
  return full;
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (req.method === "GET" && url.pathname === "/api/health") {
      json(res, 200, mailStatus());
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/send") {
      const raw = await readBody(req, 3_000_000);
      const result = await sendTicketEmail(JSON.parse(raw));
      json(res, 200, { id: result.id });
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      json(res, 404, { error: "Not found." });
      return;
    }
    const full = filePath(url.pathname);
    if (!full) {
      json(res, 404, { error: "Not found." });
      return;
    }
    const file = await readFile(full);
    const type = types[extname(full)] || "application/octet-stream";
    send(res, 200, file, { "Content-Type": type });
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "EISDIR") {
      json(res, 404, { error: "Not found." });
      return;
    }
    const status = error.status || 500;
    json(res, status, { error: error.message || "Could not send the email." });
  }
});

server.listen(port, "127.0.0.1", () => {
  const ready = process.env.RESEND_API_KEY ? "Resend is configured" : "Add RESEND_API_KEY to .env before sending";
  console.log(`Tix is running at http://127.0.0.1:${port}`);
  console.log(ready);
});
