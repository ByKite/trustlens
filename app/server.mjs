import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  AGENT_ID_CONTRACT,
  ClientInputError,
  REASON_LABELS,
  REGISTRY_ABI,
  TrustLensService,
  VERDICT_LABELS,
  buildBawCommands,
  computeSkillHash,
  encodeReviewContractCalldata,
  encodeReviewSkillCalldata,
  normalizeSkillUrl,
} from "./inspector.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const SKILL_PATH = path.join(__dirname, "..", "skill", "SKILL.md");
const CURATED_PATH = path.join(__dirname, "curated.json");

const ALLOWED_RUNTIME_ENV_KEYS = new Set([
  "PORT",
  "HOST",
  "TRUSTLENS_LIVE_URL",
  "BSC_RPC_URL",
  "TRUSTLENS_CONTRACT",
  "ETHERSCAN_API_KEY",
  "TRUSTLENS_ALLOW_NON_MAINNET_REGISTRY",
  "TRUSTLENS_ALLOW_FAKEIP",
]);

function loadDotEnvAllowlisted(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const raw of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const idx = line.indexOf("=");
    const key = line.slice(0, idx).trim();
    if (!ALLOWED_RUNTIME_ENV_KEYS.has(key)) continue;
    const val = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

// Only read app-local .env with a strict allowlist; never load entry/deploy .env or DEPLOYER_PRIVATE_KEY.
loadDotEnvAllowlisted(path.join(__dirname, ".env"));

const PINNED_MAINNET_REGISTRY = "0x562da67F4aD49986F2e61Fa8758FCCC9323B34fA";
const PORT = Number(process.env.PORT || 4310);
const HOST = process.env.HOST || "127.0.0.1";
const LIVE_URL = process.env.TRUSTLENS_LIVE_URL || "https://trustlens.thecode.blog";
const RPC_URL = process.env.BSC_RPC_URL || "https://bsc-rpc.publicnode.com";
const REGISTRY_CONTRACT = process.env.TRUSTLENS_CONTRACT || "";
const ALLOW_NON_MAINNET_REGISTRY = process.env.TRUSTLENS_ALLOW_NON_MAINNET_REGISTRY === "1";
const ETHERSCAN_API_KEY = process.env.ETHERSCAN_API_KEY || "";

const curated = JSON.parse(fs.readFileSync(CURATED_PATH, "utf8"));

const service = new TrustLensService({
  rpcUrl: RPC_URL,
  registryAddress: REGISTRY_CONTRACT,
  etherscanApiKey: ETHERSCAN_API_KEY,
  liveUrl: LIVE_URL,
});

const REGISTRY_MATCHES_PINNED = Boolean(
  service.registryAddress &&
  service.registryAddress.toLowerCase() === PINNED_MAINNET_REGISTRY.toLowerCase(),
);
const WRITE_ENDPOINTS_ENABLED = REGISTRY_MATCHES_PINNED || (ALLOW_NON_MAINNET_REGISTRY && Boolean(service.registryAddress));
if (!WRITE_ENDPOINTS_ENABLED) {
  console.warn(
    `[TrustLens] Registry contract '${service.registryAddress || "UNSET"}' does not match pinned BSC mainnet registry ${PINNED_MAINNET_REGISTRY}; write calldata endpoints are disabled.`,
  );
} else if (service.registryAddress) {
  const exists = curated.contracts.some(
    (c) => c.address.toLowerCase() === service.registryAddress.toLowerCase(),
  );
  if (!exists) {
    curated.contracts.unshift({
      address: service.registryAddress,
      name: "TrustLens Registry",
      category: "Safety",
      summary_en: "Ownerless Sybil-proof .ai safety ledger powering TrustLens.",
      summary_zh: "TrustLens 自身无主抗女巫安全评审主合约（0 管理员权限）。",
    });
  }
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".webp": "image/webp",
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}

function sendText(res, status, contentType, text) {
  res.writeHead(status, {
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
  });
  res.end(text);
}

async function readJsonBody(req, maxBytes = 16_384) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new ClientInputError("Request body too large", 413);
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new ClientInputError("Invalid JSON request body", 400);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ClientInputError("JSON request body must be an object", 400);
  }
  return parsed;
}

function safeDecodePathParam(raw) {
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    throw new ClientInputError("Malformed URL encoding", 400);
  }
}

function renderSkillMd() {
  if (!fs.existsSync(SKILL_PATH)) return "# TrustLens Skill\n";
  const raw = fs.readFileSync(SKILL_PATH, "utf8");
  return raw.replaceAll("{{TRUSTLENS_LIVE_URL}}", LIVE_URL);
}

function serveStatic(res, relPath) {
  const safePath = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, "");
  const fullPath = path.join(PUBLIC_DIR, safePath);
  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    return false;
  }
  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=300",
  });
  fs.createReadStream(fullPath).pipe(res);
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;

    if (pathname === "/healthz") {
      const rpcChainOk = await service.verifyRpcChainId().catch(() => false);
      const ready = WRITE_ENDPOINTS_ENABLED && rpcChainOk;
      return sendJson(res, ready ? 200 : 503, {
        ok: ready,
        contract: service.registryAddress || null,
        registryMatchesPinned: REGISTRY_MATCHES_PINNED,
        rpcChainOk,
      });
    }

    if (pathname === "/SKILL.md" || pathname === "/skill.md") {
      return sendText(res, 200, "text/markdown; charset=utf-8", renderSkillMd());
    }

    if (pathname === "/abi/TrustLensRegistry.json") {
      return sendJson(res, 200, REGISTRY_ABI);
    }

    if (pathname === "/api/config") {
      return sendJson(res, 200, {
        chainId: 56,
        chainHex: "0x38",
        chainName: "BNB Smart Chain",
        liveUrl: LIVE_URL,
        skillUrl: `${LIVE_URL}/SKILL.md`,
        agentIdContract: AGENT_ID_CONTRACT,
        registryContract: service.registryAddress || null,
        writesEnabled: WRITE_ENDPOINTS_ENABLED,
        bscscanContractUrl: service.registryAddress
          ? `https://bscscan.com/address/${service.registryAddress}#code`
          : null,
        reasons: REASON_LABELS,
        verdicts: VERDICT_LABELS,
      });
    }

    if (pathname === "/api/stats") {
      const stats = await service.getGlobalStats();
      return sendJson(res, 200, stats);
    }

    if (pathname === "/api/directory") {
      const dir = await service.getDirectory(curated);
      return sendJson(res, 200, dir);
    }

    if (pathname.startsWith("/api/inspect/contract/")) {
      const addr = safeDecodePathParam(pathname.slice("/api/inspect/contract/".length));
      const report = await service.inspectContract(addr);
      return sendJson(res, 200, report);
    }

    if (pathname === "/api/inspect/skill") {
      const skillUrl =
        req.method === "POST"
          ? (await readJsonBody(req)).url
          : url.searchParams.get("url");
      const report = await service.inspectSkill(skillUrl);
      return sendJson(res, 200, report);
    }

    if (pathname.startsWith("/api/sentinel/")) {
      const handle = safeDecodePathParam(pathname.slice("/api/sentinel/".length));
      const profile = await service.getSentinelProfile(handle);
      return sendJson(res, 200, profile);
    }

    if (pathname === "/api/calldata/contract" && req.method === "POST") {
      if (!WRITE_ENDPOINTS_ENABLED) {
        return sendJson(res, 503, { error: "Registry contract is not configured to the verified BSC mainnet deployment" });
      }
      const body = await readJsonBody(req);
      const verdict = Number(body.verdict);
      const reasonCode = Number(body.reasonCode ?? 0);
      const note = String(body.note || "").trim();
      if (!Number.isInteger(verdict) || verdict < 1 || verdict > 3) {
        return sendJson(res, 400, { error: "verdict must be 1 (Safe), 2 (Caution), or 3 (Danger)" });
      }
      if (!Number.isInteger(reasonCode) || reasonCode < 0 || reasonCode > 6) {
        return sendJson(res, 400, { error: "reasonCode must be 0..6" });
      }
      if (Buffer.byteLength(note, "utf8") > 280) {
        return sendJson(res, 400, { error: "note must be <= 280 UTF-8 bytes" });
      }

      const calldata = encodeReviewContractCalldata(body.target, verdict, reasonCode, note);
      const baw = buildBawCommands(service.registryAddress, calldata, body.from ?? null);
      return sendJson(res, 200, {
        chainId: 56,
        to: service.registryAddress || null,
        value: "0",
        calldata,
        baw,
      });
    }

    if (pathname === "/api/calldata/skill" && req.method === "POST") {
      if (!WRITE_ENDPOINTS_ENABLED) {
        return sendJson(res, 503, { error: "Registry contract is not configured to the verified BSC mainnet deployment" });
      }
      const body = await readJsonBody(req);
      const verdict = Number(body.verdict);
      const reasonCode = Number(body.reasonCode ?? 0);
      const note = String(body.note || "").trim();
      if (!Number.isInteger(verdict) || verdict < 1 || verdict > 3) {
        return sendJson(res, 400, { error: "verdict must be 1..3" });
      }
      if (!Number.isInteger(reasonCode) || reasonCode < 0 || reasonCode > 6) {
        return sendJson(res, 400, { error: "reasonCode must be 0..6" });
      }
      if (Buffer.byteLength(note, "utf8") > 280) {
        return sendJson(res, 400, { error: "note must be <= 280 UTF-8 bytes" });
      }

      const canonicalUrl = normalizeSkillUrl(body.url);
      if (Buffer.byteLength(canonicalUrl, "utf8") > 200) {
        return sendJson(res, 400, { error: "Skill URL must be <= 200 bytes" });
      }
      const skillHash = computeSkillHash(canonicalUrl);
      const calldata = encodeReviewSkillCalldata(skillHash, canonicalUrl, verdict, reasonCode, note);
      const baw = buildBawCommands(service.registryAddress, calldata, body.from ?? null);
      return sendJson(res, 200, {
        chainId: 56,
        to: service.registryAddress || null,
        value: "0",
        skillHash,
        skillUri: canonicalUrl,
        calldata,
        baw,
      });
    }

    if (pathname === "/" || pathname === "/index.html") {
      serveStatic(res, "index.html");
      return;
    }

    if (serveStatic(res, pathname.slice(1))) {
      return;
    }

    return sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    if (err instanceof ClientInputError) {
      return sendJson(res, err.statusCode || 400, { error: err.message });
    }
    return sendJson(res, 502, { error: "Upstream RPC or internal service error" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`TrustLens server listening on http://${HOST}:${PORT} | contract=${service.registryAddress || "UNSET"}`);
});
