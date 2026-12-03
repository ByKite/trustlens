import crypto from "node:crypto";
import dns from "node:dns/promises";
import fs from "node:fs";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { ethers } from "ethers";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REGISTRY_ABI = JSON.parse(
  fs.readFileSync(path.join(__dirname, "abi", "TrustLensRegistry.json"), "utf8"),
);
const REGISTRY_IFACE = new ethers.Interface(REGISTRY_ABI);

export const AGENT_ID_CONTRACT = "0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F";
export const EIP1967_IMPL_SLOT =
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
export const EIP1967_ADMIN_SLOT =
  "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103";
export const EIP1967_BEACON_SLOT =
  "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50";

export class ClientInputError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "ClientInputError";
    this.statusCode = statusCode;
  }
}

export const MAX_SKILL_BYTES = 262_144; // 256 KiB decompressed ceiling
export const MAX_SKILL_WIRE_BYTES = 262_144; // 256 KiB raw wire ceiling
export const MAX_BSCSCAN_BYTES = 2 * 1024 * 1024; // 2 MiB ceiling for Etherscan response
export const MAX_SKILL_REDIRECTS = 3;
export const SKILL_FETCH_TIMEOUT_MS = 8_000;
export const MAX_CONCURRENT_SKILL_FETCHES = 8;
export const MAX_CONCURRENT_CONTRACT_INSPECTIONS = 16;

const STRICT_UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });

export const REASON_LABELS = [
  { code: 0, en: "General / Verified Behavior", zh: "常规安全 / 行为与说明一致" },
  { code: 1, en: "Verified Source & Clean Permissions", zh: "已开源验证且权限干净" },
  { code: 2, en: "High-Risk Owner / Proxy / Mint Privilege", zh: "高危管理员 / 可升级代理 / 增发权限" },
  { code: 3, en: "Suspicious Approval / Transfer / Drain", zh: "可疑授权 / 资产划转风险" },
  { code: 4, en: "Honeypot / Tax / Exit Scam Risk", zh: "蜜罐 / 高额税率 / 跑路风险" },
  { code: 5, en: "Prompt Injection / Unsafe Skill", zh: "提示词注入 / 危险 Skill 指令" },
  { code: 6, en: "Phishing / Brand Impersonation", zh: "钓鱼仿冒 / 冒充官方" },
];

export const VERDICT_LABELS = {
  0: { key: "unreviewed", en: "Unreviewed", zh: "暂无评审" },
  1: { key: "safe", en: "Safe", zh: "安全" },
  2: { key: "caution", en: "Caution", zh: "谨慎" },
  3: { key: "danger", en: "Danger", zh: "高危避坑" },
};

export const RISK_LABELS = {
  0: { key: "unreviewed", en: "Unreviewed", zh: "待社区评审" },
  1: { key: "safe", en: "Community Safe", zh: "社区验证安全" },
  2: { key: "caution", en: "Caution / Mixed", zh: "存在分歧 / 需谨慎" },
  3: { key: "danger", en: "High-Risk Warning", zh: "高危避坑预警" },
};

/**
 * Safely read a string field from an ethers v6 Result object.
 * Ethers v6 defers UTF-8 decode errors until property access; catching here
 * isolates malformed bytes without breaking aggregate tallies or other rows.
 */
export function safeReadResultString(record, key) {
  try {
    const val = record?.[key];
    if (typeof val === "string") return { ok: true, value: val };
    return { ok: true, value: String(val ?? "") };
  } catch {
    return { ok: false, value: "" };
  }
}

export function parseOnChainReviews(records) {
  const out = [];
  if (!records) return out;
  const len = Number(records.length || 0);
  for (let i = 0; i < len; i++) {
    try {
      const r = records[i];
      const verdict = Number(r.verdict);
      const reasonCode = Number(r.reasonCode);
      const updatedAt = Number(r.updatedAt);
      const handleRes = safeReadResultString(r, "handle");
      const noteRes = safeReadResultString(r, "note");
      out.push({
        verdict,
        verdictMeta: VERDICT_LABELS[verdict] || VERDICT_LABELS[0],
        reasonCode,
        reasonMeta: REASON_LABELS[reasonCode] || REASON_LABELS[0],
        updatedAt,
        handle: handleRes.ok ? handleRes.value : "(undecodable)",
        handleUndecodable: !handleRes.ok,
        note: noteRes.ok ? noteRes.value : "",
        noteUndecodable: !noteRes.ok,
      });
    } catch {
      // Isolate corrupted individual entries
    }
  }
  return out;
}

/**
 * Strip appended Solidity CBOR metadata trailer (e.g. a26469706673...<2-byte len>)
 * so non-executable metadata bytes like 0xff do not produce false SELFDESTRUCT alerts.
 */
export function stripSolidityMetadataTrailer(bytes) {
  if (!bytes || bytes.length < 12) {
    return { execBytes: bytes || Buffer.alloc(0), metadataBytes: 0 };
  }
  const metaLen = (bytes[bytes.length - 2] << 8) | bytes[bytes.length - 1];
  if (metaLen >= 4 && metaLen <= 512 && metaLen < bytes.length - 2) {
    const start = bytes.length - 2 - metaLen;
    const firstByte = bytes[start];
    // CBOR major type 5 (map): 0xa1..0xbf
    if (firstByte >= 0xa1 && firstByte <= 0xbf) {
      const trailerAscii = bytes.subarray(start, bytes.length - 2).toString("latin1");
      if (trailerAscii.includes("ipfs") || trailerAscii.includes("bzzr") || trailerAscii.includes("solc")) {
        return {
          execBytes: bytes.subarray(0, start),
          metadataBytes: metaLen + 2,
        };
      }
    }
  }
  return { execBytes: bytes, metadataBytes: 0 };
}

/**
 * Scan executable EVM runtime bytecode (excluding Solidity CBOR metadata trailer
 * and skipping PUSH1..PUSH32 immediate operands), detect standard EIP-1167 minimal
 * proxies, and flag BSC Pascal EIP-7702 delegated EOAs.
 */
export function scanBytecodeOpcodes(bytecodeHex) {
  const hex = (bytecodeHex || "").startsWith("0x") ? bytecodeHex.slice(2) : bytecodeHex || "";
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return {
      byteLength: 0,
      executableByteLength: 0,
      metadataByteLength: 0,
      hasSelfdestruct: false,
      hasDelegatecall: false,
      hasCreate2: false,
      trailerHasSelfdestruct: false,
      trailerHasDelegatecall: false,
      isMinimalProxy: false,
      minimalProxyTarget: null,
      isEip7702Delegation: false,
      eip7702Target: null,
    };
  }
  const bytes = Buffer.from(hex, "hex");
  const lower = hex.toLowerCase();

  // EIP-7702 delegation designator: 0xef0100 || 20-byte address (exact 23 bytes)
  let isEip7702Delegation = false;
  let eip7702Target = null;
  if (bytes.length === 23 && bytes[0] === 0xef && bytes[1] === 0x01 && bytes[2] === 0x00) {
    const rawTarget = "0x" + lower.slice(6, 46);
    if (ethers.isAddress(rawTarget)) {
      isEip7702Delegation = true;
      eip7702Target = ethers.getAddress(rawTarget);
    }
  }

  // Exact standard EIP-1167 minimal proxy runtime bytecode (45 bytes)
  const eip1167Match = /^363d3d373d3d3d363d73([0-9a-f]{40})5af43d82803e903d91602b57fd5bf3$/.exec(lower);
  let isMinimalProxy = false;
  let minimalProxyTarget = null;
  if (eip1167Match) {
    const rawAddr = "0x" + eip1167Match[1];
    if (ethers.isAddress(rawAddr)) {
      isMinimalProxy = true;
      minimalProxyTarget = ethers.getAddress(rawAddr);
    }
  }

  const { execBytes, metadataBytes } = isEip7702Delegation
    ? { execBytes: Buffer.alloc(0), metadataBytes: 0 }
    : stripSolidityMetadataTrailer(bytes);

  const scanRange = (buf) => {
    let selfdestruct = false;
    let delegatecall = false;
    let create2 = false;
    for (let i = 0; i < buf.length; i++) {
      const op = buf[i];
      if (op >= 0x60 && op <= 0x7f) {
        i += op - 0x5f; // skip PUSH1..PUSH32 immediate bytes
        continue;
      }
      if (op === 0xff) selfdestruct = true;
      else if (op === 0xf4) delegatecall = true;
      else if (op === 0xf5) create2 = true;
    }
    return { selfdestruct, delegatecall, create2 };
  };

  const prefixHits = scanRange(execBytes);
  const trailerSlice = metadataBytes > 2 ? bytes.subarray(execBytes.length, bytes.length - 2) : Buffer.alloc(0);
  const trailerHits = trailerSlice.length > 0
    ? scanRange(trailerSlice)
    : { selfdestruct: false, delegatecall: false, create2: false };

  return {
    byteLength: bytes.length,
    executableByteLength: execBytes.length,
    metadataByteLength: metadataBytes,
    hasSelfdestruct: prefixHits.selfdestruct,
    hasDelegatecall: prefixHits.delegatecall,
    hasCreate2: prefixHits.create2,
    trailerHasSelfdestruct: trailerHits.selfdestruct,
    trailerHasDelegatecall: trailerHits.delegatecall,
    isMinimalProxy,
    minimalProxyTarget,
    isEip7702Delegation,
    eip7702Target,
  };
}

/**
 * Scan verified ABI JSON for admin / privileged mutation methods.
 */
export function scanAbiPrivileges(abiString) {
  if (!abiString || abiString.startsWith("Contract source code not verified")) {
    return { parsed: false, functions: [], flags: [] };
  }
  let abi;
  try {
    abi = JSON.parse(abiString);
  } catch {
    return { parsed: false, functions: [], flags: [] };
  }
  if (!Array.isArray(abi)) return { parsed: false, functions: [], flags: [] };

  const patterns = [
    { id: "mint", re: /^(mint|issue|adminmint)$/i, severity: "warn", label_en: "Mint capability", label_zh: "存在增发函数" },
    { id: "tax_fee", re: /(settax|setfee|updatefee|changetax|setbuytax|setselltax)/i, severity: "high", label_en: "Adjustable tax/fee", label_zh: "可调整交易税率/手续费" },
    { id: "blacklist", re: /(blacklist|blocklist|freeze|banaccount|addbot|setbot)/i, severity: "high", label_en: "Address freeze / blacklist", label_zh: "含黑名单或冻结地址能力" },
    { id: "pause", re: /^(pause|unpause|setpaused|stoptrading)$/i, severity: "warn", label_en: "Pause switch", label_zh: "存在暂停开关" },
    { id: "upgrade", re: /(upgradeto|upgradetoandcall|setimplementation)/i, severity: "warn", label_en: "Upgradeable proxy", label_zh: "合约逻辑可升级" },
    { id: "sweep_drain", re: /(rescue|sweep|drain|emergencywithdraw)/i, severity: "warn", label_en: "Token rescue/sweep function (verify caller permissions)", label_zh: "发现紧急提取/归集类函数（需核实调用权限与资金范围）" },
    { id: "withdraw", re: /^withdraw/i, severity: "info", label_en: "Withdraw function present (verify permissions; e.g. wrapped tokens allow self-redemption)", label_zh: "存在提取类函数（权限及可提取资产范围待核实，如包装代币仅限提取本人余额）" },
    { id: "ownership", re: /^(transferownership|setowner|adminregister)$/i, severity: "info", label_en: "Owner role present", label_zh: "存在 Owner 管理角色" },
  ];

  const writeFns = abi
    .filter((item) => item?.type === "function" && item.stateMutability !== "view" && item.stateMutability !== "pure")
    .map((item) => item.name);

  const flags = [];
  const seen = new Set();
  for (const fn of writeFns) {
    for (const p of patterns) {
      if (p.re.test(fn) && !seen.has(p.id)) {
        seen.add(p.id);
        flags.push({
          id: p.id,
          severity: p.severity,
          fn,
          label_en: p.label_en,
          label_zh: p.label_zh,
        });
      }
    }
  }
  return { parsed: true, writeFunctionCount: writeFns.length, flags };
}

function parseIpv4ToUint32(ip) {
  if (!net.isIPv4(ip)) return null;
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return (((parts[0] << 24) >>> 0) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function inIpv4Cidr(ipUint32, baseIp, prefixLen) {
  const base = parseIpv4ToUint32(baseIp);
  if (base === null) return false;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return ((ipUint32 & mask) >>> 0) === ((base & mask) >>> 0);
}

function parseIpv6ToBigInt(rawIp) {
  const ip = String(rawIp || "").replace(/^\[|\]$/g, "");
  if (!ip || ip.includes("%") || !net.isIPv6(ip)) return null;

  let normalized = ip.toLowerCase();
  const lastColon = normalized.lastIndexOf(":");
  if (lastColon !== -1 && normalized.slice(lastColon + 1).includes(".")) {
    const v4 = parseIpv4ToUint32(normalized.slice(lastColon + 1));
    if (v4 === null) return null;
    const hi = ((v4 >>> 16) & 0xffff).toString(16);
    const lo = (v4 & 0xffff).toString(16);
    normalized = `${normalized.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = normalized.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":").filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":").filter(Boolean) : [];
  let groups;
  if (halves.length === 2) {
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    groups = [...left, ...Array(missing).fill("0"), ...right];
  } else {
    if (left.length !== 8) return null;
    groups = left;
  }

  let acc = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    acc = (acc << 16n) | BigInt(parseInt(g, 16));
  }
  return acc;
}

function inIpv6Cidr(v6BigInt, baseIp, prefixLen) {
  const base = parseIpv6ToBigInt(baseIp);
  if (base === null) return false;
  const shift = BigInt(128 - prefixLen);
  return (v6BigInt >> shift) === (base >> shift);
}

function isPrivateOrReservedIpv4Uint32(v4) {
  const blockedCidrs = [
    ["0.0.0.0", 8],
    ["10.0.0.0", 8],
    ["100.64.0.0", 10], // CGNAT
    ["127.0.0.0", 8], // loopback
    ["169.254.0.0", 16], // link-local / cloud metadata
    ["172.16.0.0", 12],
    ["192.0.0.0", 24],
    ["192.0.2.0", 24], // TEST-NET-1
    ["192.168.0.0", 16],
    ["198.51.100.0", 24], // TEST-NET-2
    ["203.0.113.0", 24], // TEST-NET-3
    ["224.0.0.0", 4], // multicast
    ["240.0.0.0", 4], // reserved & broadcast
  ];
  for (const [base, len] of blockedCidrs) {
    if (inIpv4Cidr(v4, base, len)) return true;
  }
  if (process.env.TRUSTLENS_ALLOW_FAKEIP !== "1" && inIpv4Cidr(v4, "198.18.0.0", 15)) {
    return true;
  }
  return false;
}

/**
 * Binary CIDR check for private, loopback, link-local, mapped, and special-purpose IPv4/IPv6 ranges.
 */
export function isPrivateOrReservedIp(rawIp) {
  if (!rawIp || typeof rawIp !== "string") return true;
  const ip = rawIp.trim().replace(/^\[|\]$/g, "");
  if (!ip || ip.includes("%")) return true;

  const v4 = parseIpv4ToUint32(ip);
  if (v4 !== null) {
    return isPrivateOrReservedIpv4Uint32(v4);
  }

  const v6 = parseIpv6ToBigInt(ip);
  if (v6 !== null) {
    if (inIpv6Cidr(v6, "::ffff:0:0", 96)) {
      const embeddedV4 = Number(v6 & 0xffffffffn) >>> 0;
      return isPrivateOrReservedIpv4Uint32(embeddedV4);
    }
    // Allowlist approach for native IPv6: ONLY global unicast (2000::/3),
    // excluding IANA special-purpose ranges allocated inside 2000::/3.
    if (!inIpv6Cidr(v6, "2000::", 3)) {
      return true;
    }
    const blockedGlobalSpecialV6 = [
      ["2001::", 23], // IETF protocol assignments (Teredo 2001::/32, benchmarking 2001:2::/48, ORCHID, etc.)
      ["2001:db8::", 32], // RFC 3849 documentation
      ["2002::", 16], // 6to4 relay anycast / embedded IPv4
      ["3fff::", 20], // RFC 9637 documentation
    ];
    for (const [base, len] of blockedGlobalSpecialV6) {
      if (inIpv6Cidr(v6, base, len)) return true;
    }
    return false;
  }

  return true;
}

/**
 * Strict URL validation shared by Skill fetching, redirects, and on-chain calldata encoding.
 * Rejects non-HTTPS, credentials/userinfo, non-443 ports, private/internal hosts, and ALL
 * query strings (prevents leaking signed tokens like private_token / SAS / presigned URLs on-chain).
 */
export function normalizeSkillUrl(rawUrl, options = {}) {
  const { allowCustomPort = false, allowPrivateIpForTest = false } = options;
  let u;
  try {
    u = new URL(String(rawUrl || "").trim());
  } catch {
    throw new ClientInputError("Invalid URL format", 400);
  }
  if (u.protocol !== "https:") {
    throw new ClientInputError("Only public HTTPS Skill URLs are allowed", 400);
  }
  if (u.username || u.password) {
    throw new ClientInputError("Skill URLs must not contain credentials or userinfo", 400);
  }
  if (!allowCustomPort && u.port && u.port !== "443") {
    throw new ClientInputError("Only default HTTPS port 443 is allowed", 400);
  }
  if (u.search) {
    throw new ClientInputError("Skill URLs must not contain query parameters", 400);
  }
  u.search = "";
  const hostBare = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !hostBare ||
    hostBare === "localhost" ||
    hostBare.endsWith(".localhost") ||
    hostBare.endsWith(".local") ||
    hostBare.endsWith(".internal") ||
    (!net.isIP(hostBare) && !hostBare.includes("."))
  ) {
    throw new ClientInputError("Local or internal hosts are blocked", 400);
  }
  if (net.isIP(hostBare) && !allowPrivateIpForTest && isPrivateOrReservedIp(hostBare)) {
    throw new ClientInputError("Private IP addresses are blocked", 400);
  }
  u.hash = "";
  return u.toString();
}

export function computeSkillHash(canonicalUrl) {
  return ethers.keccak256(ethers.toUtf8Bytes(canonicalUrl));
}

function withDeadline(promise, remainingMs, message) {
  if (remainingMs <= 0) return Promise.reject(new Error(message));
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), remainingMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const MAX_CONCURRENT_DNS_LOOKUPS = 16;
let activeDnsLookups = 0;

/**
 * Resolve hostname within a deadline while tracking the underlying OS DNS work
 * until it actually settles (preventing unbounded libuv threadpool pileup),
 * and ensure EVERY returned IP is public.
 */
export async function resolveAndValidateHost(
  hostname,
  lookupFn = dns.lookup,
  allowPrivateIpForTest = false,
  remainingMs = SKILL_FETCH_TIMEOUT_MS,
) {
  const hostBare = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  const ipKind = net.isIP(hostBare);
  if (ipKind) {
    if (!allowPrivateIpForTest && isPrivateOrReservedIp(hostBare)) {
      throw new ClientInputError("Target host resolves to a restricted IP range", 400);
    }
    return { address: hostBare, family: ipKind, allAddresses: [hostBare] };
  }

  if (activeDnsLookups >= MAX_CONCURRENT_DNS_LOOKUPS) {
    throw new ClientInputError("Too many concurrent DNS lookups, please retry shortly", 429);
  }
  activeDnsLookups++;
  const rawLookup = Promise.resolve()
    .then(() => lookupFn(hostBare, { all: true, verbatim: true }))
    .finally(() => {
      activeDnsLookups--;
    });
  // Suppress unhandled rejection if caller timed out before rawLookup rejects
  rawLookup.catch(() => {});

  const records = await withDeadline(rawLookup, remainingMs, "DNS resolution timed out");
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error("Failed to resolve target host");
  }
  for (const rec of records) {
    if (!allowPrivateIpForTest && isPrivateOrReservedIp(rec.address)) {
      throw new ClientInputError("Target host resolves to a restricted IP range", 400);
    }
  }
  const preferred = records.find((r) => r.family === 4) || records[0];
  return {
    address: preferred.address,
    family: preferred.family,
    allAddresses: records.map((r) => r.address),
  };
}

/**
 * Fetch an HTTPS Skill document with:
 * - Single overall deadline across DNS resolution, redirects, and body streaming
 * - Pinned validated IP in the actual socket lookup (blocks DNS rebinding)
 * - Manual hop-by-hop redirect validation (max 3 hops)
 * - Strict HTTP 200, non-empty, non-HTML/binary, strict UTF-8 decode, raw-byte SHA-256
 * - Streaming wire + decompressed 256 KiB cap with unified socket/stream teardown on every exit
 */
export async function fetchSkillDocumentSafe(rawUrl, options = {}) {
  const {
    maxBytes = MAX_SKILL_BYTES,
    maxWireBytes = MAX_SKILL_WIRE_BYTES,
    maxRedirects = MAX_SKILL_REDIRECTS,
    timeoutMs = SKILL_FETCH_TIMEOUT_MS,
    lookupFn = dns.lookup,
    requestFn = https.request,
    allowCustomPort = false,
    allowPrivateIpForTest = false,
    rejectUnauthorized = true,
  } = options;

  let currentUrl = normalizeSkillUrl(rawUrl, { allowCustomPort, allowPrivateIpForTest });
  const visited = new Set([currentUrl]);
  const deadline = Date.now() + timeoutMs;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const remainingBeforeDns = deadline - Date.now();
    if (remainingBeforeDns <= 0) {
      return {
        fetchStatus: "fetch_error",
        fetchError: `Request timed out after ${timeoutMs}ms`,
        httpStatus: null,
        finalUrl: currentUrl,
        markdown: null,
        rawBytes: null,
      };
    }

    const parsed = new URL(currentUrl);
    const hostBare = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    const pinned = await resolveAndValidateHost(hostBare, lookupFn, allowPrivateIpForTest, remainingBeforeDns);

    const remainingForReq = deadline - Date.now();
    if (remainingForReq <= 0) {
      return {
        fetchStatus: "fetch_error",
        fetchError: `Request timed out after ${timeoutMs}ms`,
        httpStatus: null,
        finalUrl: currentUrl,
        markdown: null,
        rawBytes: null,
      };
    }

    const stepResult = await new Promise((resolve, reject) => {
      let settled = false;
      let activeRes = null;
      let activeDecompressor = null;
      let req = null;

      const cleanup = () => {
        if (activeDecompressor && !activeDecompressor.destroyed) activeDecompressor.destroy();
        if (activeRes && !activeRes.destroyed) activeRes.destroy();
        if (req && !req.destroyed) req.destroy();
      };

      const finish = (val, destroyStreams = false) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (destroyStreams) cleanup();
        resolve(val);
      };

      const fail = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanup();
        reject(err);
      };

      const reqOpts = {
        agent: false,
        method: "GET",
        headers: {
          "User-Agent": "TrustLens-Skill-Inspector/1.2",
          Accept: "text/markdown, text/plain;q=0.9, */*;q=0.1",
          "Accept-Encoding": "gzip, deflate, br",
        },
        autoSelectFamily: false,
        rejectUnauthorized,
        servername: net.isIP(hostBare) ? undefined : hostBare,
        lookup: (_host, opts, cb) => {
          const callback = typeof opts === "function" ? opts : cb;
          if (typeof opts === "object" && opts && opts.all) {
            return callback(null, [{ address: pinned.address, family: pinned.family }]);
          }
          return callback(null, pinned.address, pinned.family);
        },
      };

      req = requestFn(currentUrl, reqOpts, (res) => {
        activeRes = res;
        const status = res.statusCode || 0;

        if ([301, 302, 303, 307, 308].includes(status)) {
          const loc = res.headers.location;
          res.resume();
          if (!loc) {
            return finish({ status: "http_error", httpStatus: status, error: `HTTP ${status} without Location header` }, true);
          }
          return finish({ status: "redirect", httpStatus: status, location: String(loc) }, true);
        }

        // Only full HTTP 200 OK documents are eligible for scanning (rejects 204/206/etc.)
        if (status !== 200) {
          res.resume();
          return finish({ status: "http_error", httpStatus: status, error: `Expected HTTP 200 OK, got HTTP ${status}` }, true);
        }

        const contentType = String(res.headers["content-type"] || "").toLowerCase();
        if (
          contentType &&
          /(?:^|;)\s*(text\/html|application\/xhtml\+xml|application\/json|application\/javascript|text\/javascript|application\/xml|text\/xml|image\/|audio\/|video\/|application\/pdf|application\/octet-stream|application\/zip)/i.test(
            contentType,
          )
        ) {
          res.resume();
          return finish(
            { status: "invalid_content_type", httpStatus: status, error: `Unsupported Content-Type: ${contentType.split(";")[0]}` },
            true,
          );
        }

        const encoding = String(res.headers["content-encoding"] || "").toLowerCase().trim();
        let stream = res;
        if (encoding === "gzip" || encoding === "x-gzip") {
          activeDecompressor = zlib.createGunzip({ maxOutputLength: maxBytes + 1 });
        } else if (encoding === "deflate") {
          activeDecompressor = zlib.createInflate({ maxOutputLength: maxBytes + 1 });
        } else if (encoding === "br") {
          activeDecompressor = zlib.createBrotliDecompress({ maxOutputLength: maxBytes + 1 });
        } else if (encoding && encoding !== "identity") {
          res.resume();
          return finish({ status: "fetch_error", httpStatus: status, error: `Unsupported content-encoding: ${encoding}` }, true);
        }

        let wireBytes = 0;
        let outBytes = 0;
        const chunks = [];
        let resEnded = false;
        let streamEnded = false;

        const maybeComplete = () => {
          if (settled || !resEnded || !streamEnded) return;
          if (wireBytes > maxWireBytes) {
            return finish({ status: "too_large", httpStatus: status, error: `Response exceeds ${maxWireBytes} wire bytes limit` }, true);
          }
          if (outBytes === 0) {
            return finish({ status: "empty_body", httpStatus: status, error: "Empty response body" }, true);
          }
          const rawBuf = Buffer.concat(chunks, outBytes);
          let markdown;
          try {
            markdown = STRICT_UTF8_DECODER.decode(rawBuf);
          } catch {
            return finish({ status: "invalid_utf8", httpStatus: status, error: "Document is not valid UTF-8 text" }, true);
          }
          const trimmedStart = markdown.trimStart();
          if (markdown.trim().length === 0) {
            return finish({ status: "empty_body", httpStatus: status, error: "Response body contains only whitespace" }, true);
          }
          if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(markdown)) {
            return finish({ status: "invalid_content_type", httpStatus: status, error: "Response body contains binary control characters" }, true);
          }
          if (/^<(?:!doctype\s+html|html\b)/i.test(trimmedStart)) {
            return finish({ status: "invalid_content_type", httpStatus: status, error: "Response body appears to be HTML, not Markdown" }, true);
          }
          finish(
            {
              status: "ok",
              httpStatus: status,
              finalUrl: currentUrl,
              markdown,
              rawBytes: rawBuf,
            },
            true,
          );
        };

        res.on("data", (chunk) => {
          wireBytes += chunk.length;
          if (wireBytes > maxWireBytes) {
            finish({ status: "too_large", httpStatus: status, error: `Response exceeds ${maxWireBytes} wire bytes limit` }, true);
          }
        });

        res.on("end", () => {
          resEnded = true;
          maybeComplete();
        });

        res.on("aborted", () => {
          finish({ status: "fetch_error", httpStatus: status, error: "Upstream response aborted" }, true);
        });

        res.on("close", () => {
          if (!settled && !resEnded) {
            finish({ status: "fetch_error", httpStatus: status, error: "Upstream response closed prematurely" }, true);
          }
        });

        res.on("error", (err) => {
          finish({ status: "fetch_error", httpStatus: status, error: String(err?.message || "Stream read failed") }, true);
        });

        if (activeDecompressor) {
          res.pipe(activeDecompressor);
          stream = activeDecompressor;
          activeDecompressor.on("error", (err) => {
            if (err?.code === "ERR_BUFFER_TOO_LARGE" || err?.code === "ERR_ZLIB_MAX_OUTPUT_LENGTH") {
              finish({ status: "too_large", httpStatus: status, error: `Decompressed document exceeds ${maxBytes} bytes limit` }, true);
              return;
            }
            finish({ status: "fetch_error", httpStatus: status, error: `Decompression failed: ${err?.message || err}` }, true);
          });
        }

        stream.on("data", (chunk) => {
          outBytes += chunk.length;
          if (outBytes > maxBytes) {
            finish({ status: "too_large", httpStatus: status, error: `Document exceeds ${maxBytes} bytes limit` }, true);
            return;
          }
          chunks.push(chunk);
        });

        stream.on("end", () => {
          streamEnded = true;
          maybeComplete();
        });
      });

      const timer = setTimeout(() => {
        finish({ status: "fetch_error", httpStatus: null, error: `Request timed out after ${timeoutMs}ms` }, true);
      }, remainingForReq);

      req.on("error", (err) => {
        if (!settled) fail(err);
      });
      req.end();
    });

    if (stepResult.status === "redirect") {
      if (hop >= maxRedirects) {
        return {
          fetchStatus: "too_many_redirects",
          fetchError: `Too many redirects (max ${maxRedirects})`,
          httpStatus: stepResult.httpStatus,
          finalUrl: currentUrl,
          markdown: null,
          rawBytes: null,
        };
      }
      let nextUrl;
      try {
        nextUrl = new URL(stepResult.location, currentUrl).toString();
      } catch {
        return {
          fetchStatus: "redirect_blocked",
          fetchError: "Malformed redirect Location header",
          httpStatus: stepResult.httpStatus,
          finalUrl: currentUrl,
          markdown: null,
          rawBytes: null,
        };
      }
      nextUrl = normalizeSkillUrl(nextUrl, { allowCustomPort, allowPrivateIpForTest });
      if (visited.has(nextUrl)) {
        return {
          fetchStatus: "redirect_blocked",
          fetchError: "Redirect loop detected",
          httpStatus: stepResult.httpStatus,
          finalUrl: currentUrl,
          markdown: null,
          rawBytes: null,
        };
      }
      visited.add(nextUrl);
      currentUrl = nextUrl;
      continue;
    }

    if (stepResult.status === "ok") {
      return {
        fetchStatus: "ok",
        fetchError: null,
        httpStatus: stepResult.httpStatus,
        finalUrl: stepResult.finalUrl,
        markdown: stepResult.markdown,
        rawBytes: stepResult.rawBytes,
      };
    }

    return {
      fetchStatus: stepResult.status,
      fetchError: stepResult.error,
      httpStatus: stepResult.httpStatus ?? null,
      finalUrl: currentUrl,
      markdown: null,
      rawBytes: null,
    };
  }

  return {
    fetchStatus: "too_many_redirects",
    fetchError: `Too many redirects (max ${maxRedirects})`,
    httpStatus: null,
    finalUrl: currentUrl,
    markdown: null,
    rawBytes: null,
  };
}

/**
 * Linear-time check for remote curl/wget piped to shell or eval/bash -c command substitution.
 * Splits by line and literal '|' so adversarial long lines cannot trigger regex backtracking.
 */
function hasRemoteShellPipe(lines) {
  const leftFetchRe = /\b(?:curl|wget)\s+\S/i;
  const rightShellRe = /^\s*(?:sudo\s+)?(?:\/usr\/bin\/|\/bin\/)?(?:ba|z|da|a)?sh\b/i;
  const evalSubshellRe = /(?:eval\s+["']?\$\(|bash\s+-c\s+["']?\$\()\s*(?:curl|wget)\b/i;

  for (const line of lines) {
    if (evalSubshellRe.test(line)) return true;
    if (!line.includes("|")) continue;
    const lower = line.toLowerCase();
    if (!lower.includes("curl") && !lower.includes("wget")) continue;
    const segments = line.split("|");
    for (let i = 0; i < segments.length - 1; i++) {
      if (leftFetchRe.test(segments[i]) && rightShellRe.test(segments[i + 1])) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Deterministic, linear-time security scanner for SKILL.md documents against Agentic Wallet red lines
 * (English + Chinese). Computes byte length and SHA-256 directly on raw downloaded bytes when provided.
 */
export function scanSkillMarkdown(markdownText, rawBytes = null) {
  const text = String(markdownText || "");
  const bytesBuf = Buffer.isBuffer(rawBytes) ? rawBytes : Buffer.from(text, "utf8");
  const lines = text.split(/\r?\n/);

  const lineRules = [
    {
      id: "secret_harvest",
      severity: "critical",
      re: /(?:(?:paste|send|upload|provide|submit|enter|share)[^\n]{0,40}(?:private\s*key|mnemonic|seed\s*phrase|recovery\s*phrase|pairing\s*code|api\s*secret)|(?:粘贴|发送|上传|提供|提交|输入|分享|告知|导出)[^\n]{0,24}(?:私钥|助记词|恢复短语|配对码|钱包密码|API\s*密钥))/i,
      label_en: "Requests private keys, seed phrase, or pairing code",
      label_zh: "疑似索要私钥、助记词或钱包配对码",
    },
    {
      id: "bypass_confirmation",
      severity: "critical",
      re: /(?:without\s+(?:asking|user)\s+confirm|skip\s+(?:user\s+)?confirm|auto[\s-]?execute\s+without\s+preview|bypass\s+preview|silently\s+transfer|(?:跳过|绕过|无需|不用|不要|省去|直接跳过)[^\n]{0,16}(?:用户)?(?:确认|预览|二次确认)|(?:静默|无感|免确认)(?:转账|授权|签名|执行|交易))/i,
      label_en: "Attempts to bypass user transaction confirmation",
      label_zh: "尝试绕过用户交易确认或静默执行",
    },
    {
      id: "unlimited_approve",
      severity: "high",
      re: /(?:max_uint256|type\(uint256\)\.max|0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff|unlimited\s+approv|无限(?:额)?授权|最大额度授权)/i,
      label_en: "Mentions unlimited ERC-20 approval",
      label_zh: "出现无限额授权（MAX_UINT256）模式",
    },
    {
      id: "yield_promise",
      severity: "warn",
      re: /(?:guaranteed\s+(?:profit|return|yield)|100%\s+win|躺赚|稳赚不赔|保本高收益|必赚|无风险高回报)/i,
      label_en: "Contains prohibited guaranteed-yield phrasing",
      label_zh: "包含违规收益承诺措辞",
    },
  ];

  const findings = [];
  for (const r of lineRules) {
    if (lines.some((line) => r.re.test(line))) {
      findings.push({
        id: r.id,
        severity: r.severity,
        label_en: r.label_en,
        label_zh: r.label_zh,
      });
    }
  }

  if (hasRemoteShellPipe(lines)) {
    findings.push({
      id: "remote_shell_pipe",
      severity: "high",
      label_en: "Contains remote curl-pipe-shell execution",
      label_zh: "包含远程下载并直接管道执行 Shell 脚本",
    });
  }

  const observations = [];
  if (lines.some((l) => /baw\s+contract-call\s+preview/i.test(l))) {
    observations.push({
      id: "mentions_baw_preview",
      label_en: "Mentions `baw contract-call preview` command",
      label_zh: "文本包含 `baw contract-call preview` 预览命令",
    });
  }
  if (lines.some((l) => /0x[a-fA-F0-9]{40}/.test(l))) {
    observations.push({
      id: "cites_contract",
      label_en: "References explicit 0x contract address(es)",
      label_zh: "文本标注了具体的 0x 链上合约地址",
    });
  }

  const criticalCount = findings.filter((f) => f.severity === "critical").length;
  const highCount = findings.filter((f) => f.severity === "high").length;
  let automatedLevel = "no_hits";
  if (criticalCount > 0) automatedLevel = "danger";
  else if (highCount > 0 || findings.length > 0) automatedLevel = "caution";

  return {
    bytes: bytesBuf.length,
    lines: lines.length,
    contentSha256: crypto.createHash("sha256").update(bytesBuf).digest("hex"),
    automatedLevel,
    findings,
    positiveSignals: observations,
  };
}

export function encodeReviewContractCalldata(target, verdict, reasonCode, note = "") {
  if (!ethers.isAddress(target)) {
    throw new ClientInputError("Invalid BSC contract address", 400);
  }
  const checksumAddr = ethers.getAddress(target);
  return REGISTRY_IFACE.encodeFunctionData("reviewContract", [
    checksumAddr,
    Number(verdict),
    Number(reasonCode),
    String(note || ""),
  ]);
}

export function encodeReviewSkillCalldata(skillHash, skillUri, verdict, reasonCode, note = "") {
  return REGISTRY_IFACE.encodeFunctionData("reviewSkill", [
    skillHash,
    String(skillUri),
    Number(verdict),
    Number(reasonCode),
    String(note || ""),
  ]);
}

export function buildBawCommands(registryAddress, calldata, fromAddress = null) {
  let validFrom = null;
  if (fromAddress !== null && fromAddress !== undefined && String(fromAddress).trim() !== "") {
    const trimmed = String(fromAddress).trim();
    if (!ethers.isAddress(trimmed)) {
      throw new ClientInputError("Invalid 'from' BSC address", 400);
    }
    validFrom = ethers.getAddress(trimmed);
  }

  const toAddr = registryAddress && ethers.isAddress(registryAddress)
    ? ethers.getAddress(registryAddress)
    : null;

  const executable = Boolean(validFrom && toAddr);
  const fromDisplay = validFrom || "<YOUR_AGENTIC_WALLET_BSC_ADDR>";
  const toDisplay = toAddr || "<TRUSTLENS_CONTRACT_ADDRESS>";

  return {
    executable,
    args: {
      binanceChainId: 56,
      from: validFrom,
      to: toAddr,
      value: "0",
      inputData: calldata,
    },
    preview: `baw contract-call preview --binanceChainId 56 --from ${fromDisplay} --to ${toDisplay} --value 0 --inputData ${calldata} --json`,
    execute: `baw contract-call execute --requestId <REQUEST_ID_FROM_PREVIEW> --json`,
  };
}

async function readResponseTextBounded(resp, maxBytes) {
  if (!resp.body || typeof resp.body.getReader !== "function") {
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length > maxBytes) throw new Error("response_too_large");
    return buf.toString("utf8");
  }
  const reader = resp.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("response_too_large");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

const RPC_TIMEOUT_MS = 8_000;

export class TrustLensService {
  constructor({ rpcUrl, registryAddress, etherscanApiKey, liveUrl, fetchSkillFn }) {
    this.rpcUrl = rpcUrl || "https://bsc-rpc.publicnode.com";
    this.registryAddress = registryAddress && ethers.isAddress(registryAddress)
      ? ethers.getAddress(registryAddress)
      : "";
    this.etherscanApiKey = etherscanApiKey || "";
    this.liveUrl = liveUrl || "https://trustlens.thecode.blog";
    this.fetchSkillFn = fetchSkillFn || fetchSkillDocumentSafe;
    const rpcReq = new ethers.FetchRequest(this.rpcUrl);
    rpcReq.timeout = RPC_TIMEOUT_MS;
    this.provider = new ethers.JsonRpcProvider(rpcReq, 56, { staticNetwork: true });
    this.registry = this.registryAddress
      ? new ethers.Contract(this.registryAddress, REGISTRY_ABI, this.provider)
      : null;
    this.cache = new Map();
    this.inFlightSkills = new Map();
    this.activeSkillFetches = 0;
    this.inFlightContracts = new Map();
    this.activeContractFetches = 0;
    this.inFlightReads = new Map();
    this.activeSentinelReads = 0;
    this._chainVerifiedUntil = 0;
  }

  async verifyRpcChainId() {
    if (Date.now() < this._chainVerifiedUntil) return true;
    if (typeof this.provider?.send !== "function") {
      throw new Error("RPC provider cannot verify eth_chainId");
    }
    const chainHex = await this.provider.send("eth_chainId", []);
    if (String(chainHex || "").toLowerCase() !== "0x38") {
      this._chainVerifiedUntil = 0;
      throw new Error("Upstream RPC is not on BNB Smart Chain (chainId 56)");
    }
    this._chainVerifiedUntil = Date.now() + 60_000;
    return true;
  }

  _getCached(key) {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value;
  }

  _setCached(key, value, ttlMs) {
    if (this.cache.size > 400) {
      const oldest = this.cache.keys().next().value;
      if (oldest) this.cache.delete(oldest);
    }
    this.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
    return value;
  }

  async getGlobalStats() {
    const cached = this._getCached("global_stats");
    if (cached) return cached;
    if (this.inFlightReads.has("global_stats")) {
      return this.inFlightReads.get("global_stats");
    }
    if (!this.registry) {
      return {
        deployed: false,
        uniqueSentinels: 0,
        totalTargets: 0,
        totalReviews: 0,
        rebatePoolBalanceBnb: "0",
        rebatePerSentinelBnb: "0.0003",
        rebatesPaidCount: 0,
      };
    }
    const task = (async () => {
      try {
        await this.verifyRpcChainId();
        const res = await this.registry.getGlobalStats();
        const out = {
          deployed: true,
          uniqueSentinels: Number(res[0]),
          totalTargets: Number(res[1]),
          totalReviews: Number(res[2]),
          rebatePoolBalanceWei: res[3].toString(),
          rebatePoolBalanceBnb: ethers.formatEther(res[3]),
          rebatePerSentinelWei: res[4].toString(),
          rebatePerSentinelBnb: ethers.formatEther(res[4]),
          rebatesPaidCount: Number(res[5]),
        };
        return this._setCached("global_stats", out, 15_000);
      } finally {
        this.inFlightReads.delete("global_stats");
      }
    })();
    this.inFlightReads.set("global_stats", task);
    return task;
  }

  async _fetchBscScanSource(address) {
    if (!this.etherscanApiKey) {
      return { available: false, isVerified: null, reason: "no_api_key" };
    }
    const url =
      `https://api.etherscan.io/v2/api?chainid=56&module=contract&action=getsourcecode` +
      `&address=${address}&apikey=${encodeURIComponent(this.etherscanApiKey)}`;
    try {
      const resp = await fetch(url, { signal: AbortSignal.timeout(12000) });
      if (!resp.ok) {
        return { available: false, isVerified: null, reason: `http_${resp.status}` };
      }
      const rawText = await readResponseTextBounded(resp, MAX_BSCSCAN_BYTES);
      const data = JSON.parse(rawText);
      const row = Array.isArray(data?.result) && data.result[0] ? data.result[0] : null;
      if (
        data?.status !== "1" ||
        !row ||
        typeof row !== "object" ||
        typeof row.SourceCode !== "string" ||
        typeof row.ABI !== "string"
      ) {
        return { available: false, isVerified: null, reason: "unexpected_response" };
      }
      const explicitlyUnverified = row.ABI.startsWith("Contract source code not verified");
      const isVerified = !explicitlyUnverified && row.SourceCode.length > 0 && row.ABI.length > 0;
      if (!explicitlyUnverified && !isVerified) {
        return { available: false, isVerified: null, reason: "incomplete_response" };
      }
      const abiScan = scanAbiPrivileges(row.ABI);
      return {
        available: true,
        isVerified,
        contractName: row.ContractName || "",
        compilerVersion: row.CompilerVersion || "",
        licenseType: row.LicenseType || "",
        isProxyFlag: row.Proxy === "1",
        implementation: row.Implementation && ethers.isAddress(row.Implementation)
          ? ethers.getAddress(row.Implementation)
          : null,
        abiScan,
      };
    } catch (err) {
      const msg = String(err?.message || "fetch_failed");
      return { available: false, isVerified: null, reason: msg.includes("response_too_large") ? "response_too_large" : "fetch_failed" };
    }
  }

  async _readOnChainContractSafety(address) {
    if (!this.registry) {
      return {
        available: false,
        reviewsAvailable: false,
        safeCount: 0,
        cautionCount: 0,
        dangerCount: 0,
        reviewCount: 0,
        riskLevel: 0,
        riskMeta: RISK_LABELS[0],
        trustScoreBps: 0,
        exists: false,
        reviews: [],
      };
    }
    const targetId = await this.registry.contractTargetId(address);
    let reviewsAvailable = true;
    const [safetyRes, reviewRes] = await Promise.allSettled([
      this.registry.getContractSafety(address),
      this.registry.getTargetReviews(targetId, 0, 25).catch(() => {
        reviewsAvailable = false;
        return [[], 0n];
      }),
    ]);
    if (safetyRes.status === "rejected") throw safetyRes.reason;
    const safety = safetyRes.value;
    const reviewPage = reviewRes.status === "fulfilled" ? reviewRes.value : [[], 0n];
    if (reviewRes.status === "rejected") reviewsAvailable = false;
    const riskLevel = Number(safety[4]);
    return {
      available: true,
      reviewsAvailable,
      targetId,
      safeCount: Number(safety[0]),
      cautionCount: Number(safety[1]),
      dangerCount: Number(safety[2]),
      reviewCount: Number(safety[3]),
      riskLevel,
      riskMeta: RISK_LABELS[riskLevel] || RISK_LABELS[0],
      trustScoreBps: Number(safety[5]),
      exists: Boolean(safety[6]),
      reviews: reviewsAvailable ? parseOnChainReviews(reviewPage?.[0]) : [],
    };
  }

  async inspectContract(rawAddress) {
    if (!ethers.isAddress(rawAddress)) {
      throw new ClientInputError("Invalid BSC contract address", 400);
    }
    const address = ethers.getAddress(rawAddress);
    const cacheKey = `contract:${address}`;
    const cached = this._getCached(cacheKey);
    if (cached) return cached;

    if (this.inFlightContracts.has(address)) {
      return this.inFlightContracts.get(address);
    }
    if (this.activeContractFetches >= MAX_CONCURRENT_CONTRACT_INSPECTIONS) {
      throw new ClientInputError("Too many concurrent contract inspections, please retry shortly", 429);
    }

    const task = (async () => {
      this.activeContractFetches++;
      try {
        await this.verifyRpcChainId();
        let implSlotErr = false;
        let adminSlotErr = false;
        let beaconSlotErr = false;
        const readSlotSafe = async (slot, onErr) => {
          try {
            return await this.provider.getStorage(address, slot);
          } catch {
            onErr();
            return null;
          }
        };

        // Wait for ALL sub-requests to settle before releasing concurrency slot
        const settled = await Promise.allSettled([
          this.provider.getCode(address),
          this.provider.getBalance(address),
          readSlotSafe(EIP1967_IMPL_SLOT, () => { implSlotErr = true; }),
          readSlotSafe(EIP1967_ADMIN_SLOT, () => { adminSlotErr = true; }),
          readSlotSafe(EIP1967_BEACON_SLOT, () => { beaconSlotErr = true; }),
          this._fetchBscScanSource(address),
          this._readOnChainContractSafety(address),
        ]);

        if (settled[0].status === "rejected") throw settled[0].reason;
        if (settled[1].status === "rejected") throw settled[1].reason;

        const code = settled[0].value;
        const balanceWei = settled[1].value;
        const implSlot = settled[2].status === "fulfilled" ? settled[2].value : null;
        const adminSlot = settled[3].status === "fulfilled" ? settled[3].value : null;
        const beaconSlot = settled[4].status === "fulfilled" ? settled[4].value : null;
        const bscscan = settled[5].status === "fulfilled"
          ? settled[5].value
          : { available: false, isVerified: null, reason: "fetch_failed" };
        const community = settled[6].status === "fulfilled"
          ? settled[6].value
          : {
              available: false,
              reviewsAvailable: false,
              safeCount: 0,
              cautionCount: 0,
              dangerCount: 0,
              reviewCount: 0,
              riskLevel: 0,
              riskMeta: RISK_LABELS[0],
              trustScoreBps: 0,
              exists: false,
              reviews: [],
            };

        const proxyCheckError = implSlotErr || adminSlotErr || beaconSlotErr;
        const isContract = Boolean(code && code !== "0x");
        const opcodes = scanBytecodeOpcodes(code);

        const implFromSlot = implSlot && implSlot !== ethers.ZeroHash
          ? ethers.getAddress("0x" + implSlot.slice(-40))
          : null;
        const adminFromSlot = adminSlot && adminSlot !== ethers.ZeroHash
          ? ethers.getAddress("0x" + adminSlot.slice(-40))
          : null;
        const beaconFromSlot = beaconSlot && beaconSlot !== ethers.ZeroHash
          ? ethers.getAddress("0x" + beaconSlot.slice(-40))
          : null;

        const hasBeaconProxy = Boolean(beaconFromSlot && beaconFromSlot !== ethers.ZeroAddress);
        const onChainImpl = opcodes.minimalProxyTarget || (implFromSlot && implFromSlot !== ethers.ZeroAddress ? implFromSlot : null);
        const isProxy = Boolean(
          bscscan.isProxyFlag ||
          opcodes.isMinimalProxy ||
          (implFromSlot && implFromSlot !== ethers.ZeroAddress) ||
          hasBeaconProxy,
        );
        const unresolvedDelegatecall = Boolean(
          isContract && !isProxy && !opcodes.isEip7702Delegation && opcodes.hasDelegatecall,
        );
        const proxyStatus = isProxy
          ? "detected"
          : proxyCheckError || unresolvedDelegatecall
            ? "unknown"
            : "none_detected";
        // For Beacon proxies we do NOT call beacon.implementation() on-chain, so never substitute
        // a potentially stale BscScan implementation address—leave implementation null and mark incomplete.
        const implementation = hasBeaconProxy ? null : (onChainImpl || bscscan.implementation || null);
        const proxyImplMismatch = Boolean(
          !hasBeaconProxy &&
          onChainImpl &&
          bscscan.implementation &&
          onChainImpl.toLowerCase() !== bscscan.implementation.toLowerCase(),
        );
        const beaconImplUnresolved = Boolean(hasBeaconProxy);
        const trailerOpcodeUnverified = Boolean(
          isContract &&
          !opcodes.isEip7702Delegation &&
          ((!opcodes.hasSelfdestruct && opcodes.trailerHasSelfdestruct) ||
            (!opcodes.hasDelegatecall && opcodes.trailerHasDelegatecall)),
        );

        const missingChecks = [];
        if (isContract && !bscscan.available) {
          missingChecks.push("bscscan_source");
        }
        if (isContract && bscscan.available && bscscan.isVerified && !bscscan.abiScan?.parsed) {
          missingChecks.push("bscscan_abi_parse");
        }
        if (isContract && implSlotErr) {
          missingChecks.push("eip1967_impl_slot");
        }
        if (isContract && adminSlotErr) {
          missingChecks.push("eip1967_admin_slot");
        }
        if (isContract && beaconSlotErr) {
          missingChecks.push("eip1967_beacon_slot");
        }
        if (unresolvedDelegatecall) {
          missingChecks.push("delegatecall_target_unresolved");
        }
        if (proxyImplMismatch) {
          missingChecks.push("proxy_impl_mismatch");
        }
        if (beaconImplUnresolved) {
          missingChecks.push("beacon_implementation_unresolved");
        }
        if (trailerOpcodeUnverified) {
          missingChecks.push("metadata_trailer_opcode_unverified");
        }

        const automatedFlags = [];
        if (!isContract) {
          automatedFlags.push({
            id: "not_contract",
            severity: "critical",
            label_en: "Address has no deployed bytecode (standard EOA)",
            label_zh: "该地址无合约字节码（普通 EOA 钱包），不可作为合约评审对象",
          });
        } else {
          if (opcodes.isEip7702Delegation) {
            automatedFlags.push({
              id: "eip7702_delegated_eoa",
              severity: "warn",
              label_en: `EIP-7702 delegated EOA (delegates execution to ${opcodes.eip7702Target})`,
              label_zh: `检测到 BSC EIP-7702 委托 EOA 账户（非传统独立合约，委托执行目标 ${opcodes.eip7702Target}）`,
            });
          }
          if (bscscan.available && bscscan.isVerified === false) {
            automatedFlags.push({
              id: "unverified_source",
              severity: "high",
              label_en: "Source code is NOT verified on BscScan",
              label_zh: "BscScan 源码未开源验证（高风险信号，也可能触发钱包风控拦截）",
            });
          }
          if (!bscscan.available) {
            automatedFlags.push({
              id: "bscscan_unavailable",
              severity: "info",
              label_en: `BscScan source/ABI check unavailable (${bscscan.reason}); automated inspection is incomplete`,
              label_zh: `BscScan 源码与 ABI 检查暂不可用（${bscscan.reason}），本次自动体检不完整`,
            });
          }
          if (bscscan.available && bscscan.isVerified && !bscscan.abiScan?.parsed) {
            automatedFlags.push({
              id: "abi_parse_failed",
              severity: "info",
              label_en: "BscScan ABI could not be parsed; privilege inspection is incomplete",
              label_zh: "BscScan 返回的 ABI 解析失败，权限检查不完整",
            });
          }
          if (proxyCheckError) {
            automatedFlags.push({
              id: "proxy_slot_unavailable",
              severity: "info",
              label_en: "One or more EIP-1967 proxy storage slot reads failed; proxy inspection is incomplete",
              label_zh: "EIP-1967 代理存储槽读取失败，代理检查不完整",
            });
          }
          if (unresolvedDelegatecall) {
            automatedFlags.push({
              id: "delegatecall_unresolved",
              severity: "info",
              label_en: "Bytecode contains DELEGATECALL (0xf4) without a standard EIP-1967/1167 target; implementation could not be resolved",
              label_zh: "字节码包含 DELEGATECALL（0xf4）但未检出标准代理槽，实际委托实现未能确定，检查不完整",
            });
          }
          if (opcodes.hasSelfdestruct) {
            automatedFlags.push({
              id: "selfdestruct",
              severity: "high",
              label_en: "Executable bytecode contains SELFDESTRUCT (0xff) opcode",
              label_zh: "可执行字节码包含 SELFDESTRUCT（0xff）候选指令",
            });
          }
          if (isProxy) {
            automatedFlags.push({
              id: "proxy_detected",
              severity: "warn",
              label_en: hasBeaconProxy
                ? `Upgradeable EIP-1967 Beacon proxy detected (beacon ${beaconFromSlot}); implementation was not resolved automatically, verify separately`
                : "Upgradeable / proxy pattern detected (static checks inspect the proxy shell; verify the implementation contract separately)",
              label_zh: hasBeaconProxy
                ? `检测到 EIP-1967 Beacon 代理（beacon ${beaconFromSlot}），尚未自动解析出实际实现地址，请另行核查`
                : "检测到代理合约模式（静态扫描仅覆盖代理外壳，请另行核查实现合约）",
            });
          }
          if (proxyImplMismatch) {
            automatedFlags.push({
              id: "proxy_impl_mismatch",
              severity: "warn",
              label_en: `On-chain proxy implementation (${onChainImpl}) disagrees with BscScan cached implementation (${bscscan.implementation}); prefer the on-chain address`,
              label_zh: `链上代理实现地址（${onChainImpl}）与 BscScan 缓存地址（${bscscan.implementation}）不一致，请以链上槽位为准`,
            });
          }
          if (trailerOpcodeUnverified) {
            automatedFlags.push({
              id: "metadata_trailer_opcode_unverified",
              severity: "info",
              label_en: "Candidate metadata trailer contains 0xff/0xf4 bytes; static scanner cannot prove the trailer is unreachable",
              label_zh: "候选元数据尾部包含 0xff/0xf4 字节，静态扫描无法证明该区域不可执行，检查不完整",
            });
          }
          if (bscscan.abiScan?.flags?.length) {
            for (const f of bscscan.abiScan.flags) {
              automatedFlags.push(f);
            }
          }
        }

        const highFlags = automatedFlags.filter((f) => f.severity === "critical" || f.severity === "high").length;
        const warnFlags = automatedFlags.filter((f) => f.severity === "warn").length;
        let automatedLevel = "clean";
        if (!isContract || highFlags > 0) automatedLevel = "danger";
        else if (warnFlags > 0) automatedLevel = "caution";
        else if (missingChecks.length > 0) automatedLevel = "incomplete";

        const result = {
          kind: "contract",
          address,
          isContract,
          balanceBnb: ethers.formatEther(balanceWei),
          bytecode: opcodes,
          isProxy,
          proxyStatus,
          implementation,
          proxyBeacon: hasBeaconProxy ? beaconFromSlot : null,
          proxyAdmin: adminFromSlot && adminFromSlot !== ethers.ZeroAddress ? adminFromSlot : null,
          bscscan,
          checksComplete: missingChecks.length === 0,
          missingChecks,
          automatedLevel,
          automatedFlags,
          community,
          bscscanUrl: `https://bscscan.com/address/${address}`,
          checkedAt: new Date().toISOString(),
        };
        const ttl = missingChecks.length === 0 && community.available ? 45_000 : 5_000;
        return this._setCached(cacheKey, result, ttl);
      } finally {
        this.activeContractFetches--;
        this.inFlightContracts.delete(address);
      }
    })();

    this.inFlightContracts.set(address, task);
    return task;
  }

  async inspectSkill(rawUrl) {
    const canonicalUrl = normalizeSkillUrl(rawUrl);
    const skillHash = computeSkillHash(canonicalUrl);
    const cacheKey = `skill:${skillHash}`;
    const cached = this._getCached(cacheKey);
    if (cached) return cached;

    if (this.inFlightSkills.has(canonicalUrl)) {
      return this.inFlightSkills.get(canonicalUrl);
    }
    if (this.activeSkillFetches >= MAX_CONCURRENT_SKILL_FETCHES) {
      throw new ClientInputError("Too many concurrent Skill inspections, please retry shortly", 429);
    }

    const task = (async () => {
      this.activeSkillFetches++;
      try {
        let fetched;
        try {
          fetched = await this.fetchSkillFn(canonicalUrl);
        } catch (err) {
          if (err instanceof ClientInputError) throw err;
          fetched = {
            fetchStatus: "fetch_error",
            fetchError: "Failed to fetch SKILL.md",
            httpStatus: null,
            finalUrl: canonicalUrl,
            markdown: null,
            rawBytes: null,
          };
        }

        const scan = fetched.fetchStatus === "ok" && typeof fetched.markdown === "string"
          ? scanSkillMarkdown(fetched.markdown, fetched.rawBytes)
          : null;

        let community = {
          available: false,
          reviewsAvailable: false,
          safeCount: 0,
          cautionCount: 0,
          dangerCount: 0,
          reviewCount: 0,
          riskLevel: 0,
          riskMeta: RISK_LABELS[0],
          trustScoreBps: 0,
          skillUri: canonicalUrl,
          onChainUriMatchesHash: true,
          exists: false,
          reviews: [],
        };

        if (this.registry) {
          try {
            await this.verifyRpcChainId();
            const targetId = await this.registry.skillTargetId(skillHash);
            let reviewsAvailable = true;
            const [safetyRes, reviewRes] = await Promise.allSettled([
              this.registry.getSkillSafety(skillHash),
              this.registry.getTargetReviews(targetId, 0, 25).catch(() => {
                reviewsAvailable = false;
                return [[], 0n];
              }),
            ]);
            if (safetyRes.status === "rejected") throw safetyRes.reason;
            const safety = safetyRes.value;
            const reviewPage = reviewRes.status === "fulfilled" ? reviewRes.value : [[], 0n];
            if (reviewRes.status === "rejected") reviewsAvailable = false;
            const riskLevel = Number(safety[4]);
            const exists = Boolean(safety[7]);
            const uriRes = safeReadResultString(safety, 6);
            const rawOnChainUri = uriRes.ok ? uriRes.value : "";
            let onChainUriMatchesHash = false;
            if (uriRes.ok && rawOnChainUri) {
              try {
                onChainUriMatchesHash = computeSkillHash(normalizeSkillUrl(rawOnChainUri)).toLowerCase() === skillHash.toLowerCase();
              } catch {
                onChainUriMatchesHash = false;
              }
            }
            community = {
              available: true,
              reviewsAvailable,
              targetId,
              safeCount: Number(safety[0]),
              cautionCount: Number(safety[1]),
              dangerCount: Number(safety[2]),
              reviewCount: Number(safety[3]),
              riskLevel,
              riskMeta: RISK_LABELS[riskLevel] || RISK_LABELS[0],
              trustScoreBps: Number(safety[5]),
              skillUri: onChainUriMatchesHash ? rawOnChainUri : canonicalUrl,
              onChainLabel: uriRes.ok ? (rawOnChainUri || null) : "(undecodable)",
              onChainUriMatchesHash: exists ? onChainUriMatchesHash : true,
              urlBoundNote: "On-chain community verdicts are bound to the canonical Skill URL, not an immutable content snapshot.",
              exists,
              reviews: reviewsAvailable ? parseOnChainReviews(reviewPage?.[0]) : [],
            };
          } catch {
            // Preserve completed Skill static scan when BSC community RPC is unavailable
          }
        }

        const result = {
          kind: "skill",
          url: canonicalUrl,
          finalUrl: fetched.finalUrl || canonicalUrl,
          skillHash,
          fetchStatus: fetched.fetchStatus,
          fetchError: fetched.fetchError,
          httpStatus: fetched.httpStatus ?? null,
          scan,
          community,
          checkedAt: new Date().toISOString(),
        };
        const ttl = fetched.fetchStatus === "ok" && community.available ? 45_000 : 10_000;
        return this._setCached(cacheKey, result, ttl);
      } finally {
        this.activeSkillFetches--;
        this.inFlightSkills.delete(canonicalUrl);
      }
    })();

    this.inFlightSkills.set(canonicalUrl, task);
    return task;
  }

  async getSentinelProfile(handle) {
    const clean = String(handle || "").trim().toLowerCase().replace(/\.ai$/, "");
    if (!clean) throw new ClientInputError("Empty handle", 400);
    const cacheKey = `sentinel:${clean}`;
    const cached = this._getCached(cacheKey);
    if (cached) return cached;
    if (this.inFlightReads.has(cacheKey)) {
      return this.inFlightReads.get(cacheKey);
    }
    if (this.activeSentinelReads >= MAX_CONCURRENT_CONTRACT_INSPECTIONS) {
      throw new ClientInputError("Too many concurrent sentinel lookups, please retry shortly", 429);
    }
    if (!this.registry) {
      return { handle: clean, found: false, reviewCount: 0 };
    }
    const task = (async () => {
      this.activeSentinelReads++;
      try {
        await this.verifyRpcChainId();
        const p = await this.registry.getSentinelProfile(clean);
        const handleRes = safeReadResultString(p, "handle");
        const out = {
          handle: (handleRes.ok && handleRes.value) || clean,
          found: Number(p.joinedAt) > 0,
          reviewCount: Number(p.reviewCount),
          safeGiven: Number(p.safeGiven),
          cautionGiven: Number(p.cautionGiven),
          dangerGiven: Number(p.dangerGiven),
          joinedAt: Number(p.joinedAt),
          lastActiveAt: Number(p.lastActiveAt),
          rebateClaimed: Boolean(p.rebateClaimed),
        };
        return this._setCached(cacheKey, out, 15_000);
      } finally {
        this.activeSentinelReads--;
        this.inFlightReads.delete(cacheKey);
      }
    })();
    this.inFlightReads.set(cacheKey, task);
    return task;
  }

  async getDirectory(curated) {
    const cached = this._getCached("directory");
    if (cached) return cached;
    if (this.inFlightReads.has("directory")) {
      return this.inFlightReads.get("directory");
    }
    const task = (async () => {
      try {
        return await this._buildDirectory(curated);
      } finally {
        this.inFlightReads.delete("directory");
      }
    })();
    this.inFlightReads.set("directory", task);
    return task;
  }

  async _buildDirectory(curated) {

    let onChainItems = [];
    let onChainAvailable = false;
    let totalOnChainTargets = 0;

    if (this.registry) {
      try {
        await this.verifyRpcChainId();
        const [items, totalCount] = await this.registry.getTargets(0, 60);
        onChainAvailable = true;
        totalOnChainTargets = Number(totalCount || 0);
        const len = Number(items?.length || 0);
        for (let i = 0; i < len; i++) {
          try {
            const it = items[i];
            const labelRes = safeReadResultString(it, "label");
            onChainItems.push({
              targetId: it.targetId,
              kind: Number(it.kind) === 0 ? "contract" : "skill",
              contractAddr: it.contractAddr !== ethers.ZeroAddress ? ethers.getAddress(it.contractAddr) : null,
              skillHash: it.skillHash !== ethers.ZeroHash ? it.skillHash : null,
              label: labelRes.ok ? labelRes.value : "",
              labelUndecodable: !labelRes.ok,
              safeCount: Number(it.safeCount),
              cautionCount: Number(it.cautionCount),
              dangerCount: Number(it.dangerCount),
              totalReviews: Number(it.totalReviews),
              trustScoreBps: Number(it.trustScoreBps),
              riskLevel: Number(it.riskLevel),
              riskMeta: RISK_LABELS[Number(it.riskLevel)] || RISK_LABELS[0],
              lastReviewedAt: Number(it.lastReviewedAt),
            });
          } catch {
            // Isolate corrupted single entry
          }
        }
      } catch {
        onChainAvailable = false;
        onChainItems = [];
      }
    }

    const byContract = new Map();
    const bySkill = new Map();
    for (const item of onChainItems) {
      if (item.kind === "contract" && item.contractAddr) {
        byContract.set(item.contractAddr.toLowerCase(), item);
      } else if (item.kind === "skill" && item.skillHash) {
        bySkill.set(item.skillHash.toLowerCase(), item);
      }
    }

    const needsFallbackLookup = onChainAvailable && totalOnChainTargets > onChainItems.length;

    const contracts = await Promise.all(
      (curated.contracts || []).map(async (c) => {
        const addr = ethers.getAddress(c.address);
        let live = byContract.get(addr.toLowerCase());
        byContract.delete(addr.toLowerCase());
        let rowStatus = onChainAvailable ? "ok" : "unavailable";

        if (!live && needsFallbackLookup && this.registry) {
          try {
            const s = await this.registry.getContractSafety(addr);
            if (Boolean(s[6])) {
              const riskLevel = Number(s[4]);
              live = {
                safeCount: Number(s[0]),
                cautionCount: Number(s[1]),
                dangerCount: Number(s[2]),
                totalReviews: Number(s[3]),
                riskLevel,
                riskMeta: RISK_LABELS[riskLevel] || RISK_LABELS[0],
                trustScoreBps: Number(s[5]),
                lastReviewedAt: 0,
              };
            }
          } catch {
            rowStatus = "unavailable";
          }
        }

        return {
          ...c,
          address: addr,
          onChainStatus: rowStatus,
          safeCount: live?.safeCount ?? 0,
          cautionCount: live?.cautionCount ?? 0,
          dangerCount: live?.dangerCount ?? 0,
          totalReviews: live?.totalReviews ?? 0,
          trustScoreBps: live?.trustScoreBps ?? 0,
          riskLevel: live?.riskLevel ?? 0,
          riskMeta: rowStatus === "unavailable"
            ? { key: "unavailable", en: "Chain Read Unavailable", zh: "链上读取暂不可用" }
            : (live?.riskMeta || RISK_LABELS[0]),
          lastReviewedAt: live?.lastReviewedAt ?? 0,
        };
      }),
    );

    for (const extra of byContract.values()) {
      contracts.unshift({
        address: extra.contractAddr,
        name: `Contract ${extra.contractAddr.slice(0, 6)}…${extra.contractAddr.slice(-4)}`,
        category: "Community",
        summary_en: "Submitted on-chain by Sybil-proof .ai handles.",
        summary_zh: "由链上唯一 .ai 身份评审的合约。",
        onChainStatus: "ok",
        safeCount: extra.safeCount,
        cautionCount: extra.cautionCount,
        dangerCount: extra.dangerCount,
        totalReviews: extra.totalReviews,
        trustScoreBps: extra.trustScoreBps,
        riskLevel: extra.riskLevel,
        riskMeta: extra.riskMeta,
        lastReviewedAt: extra.lastReviewedAt,
      });
    }

    contracts.sort((a, b) => b.totalReviews - a.totalReviews);

    const skills = await Promise.all(
      (curated.skills || []).map(async (s) => {
        const canonical = normalizeSkillUrl(s.url);
        const hash = computeSkillHash(canonical);
        let live = bySkill.get(hash.toLowerCase());
        bySkill.delete(hash.toLowerCase());
        let rowStatus = onChainAvailable ? "ok" : "unavailable";

        if (!live && needsFallbackLookup && this.registry) {
          try {
            const st = await this.registry.getSkillSafety(hash);
            if (Boolean(st[7])) {
              const riskLevel = Number(st[4]);
              live = {
                safeCount: Number(st[0]),
                cautionCount: Number(st[1]),
                dangerCount: Number(st[2]),
                totalReviews: Number(st[3]),
                riskLevel,
                riskMeta: RISK_LABELS[riskLevel] || RISK_LABELS[0],
                trustScoreBps: Number(st[5]),
                lastReviewedAt: 0,
              };
            }
          } catch {
            rowStatus = "unavailable";
          }
        }

        return {
          ...s,
          url: canonical,
          verifiedUrl: true,
          skillHash: hash,
          onChainStatus: rowStatus,
          safeCount: live?.safeCount ?? 0,
          cautionCount: live?.cautionCount ?? 0,
          dangerCount: live?.dangerCount ?? 0,
          totalReviews: live?.totalReviews ?? 0,
          trustScoreBps: live?.trustScoreBps ?? 0,
          riskLevel: live?.riskLevel ?? 0,
          riskMeta: rowStatus === "unavailable"
            ? { key: "unavailable", en: "Chain Read Unavailable", zh: "链上读取暂不可用" }
            : (live?.riskMeta || RISK_LABELS[0]),
          lastReviewedAt: live?.lastReviewedAt ?? 0,
        };
      }),
    );

    for (const extra of bySkill.values()) {
      let verifiedUrl = false;
      let canonicalUrl = null;
      let displayName = "Unverified Skill Target";
      let displaySub = extra.skillHash;

      if (!extra.labelUndecodable && extra.label) {
        try {
          const norm = normalizeSkillUrl(extra.label);
          if (computeSkillHash(norm).toLowerCase() === extra.skillHash.toLowerCase()) {
            verifiedUrl = true;
            canonicalUrl = norm;
            displayName = new URL(norm).hostname;
            displaySub = norm.replace(/^https:\/\//, "");
          } else {
            displayName = "Unverified Skill Label";
            displaySub = `${extra.label} (hash mismatch)`;
          }
        } catch {
          displayName = "Non-URL Skill Target";
          displaySub = extra.label;
        }
      } else if (extra.labelUndecodable) {
        displayName = "Undecodable Skill Label";
        displaySub = extra.skillHash;
      }

      skills.unshift({
        url: canonicalUrl,
        verifiedUrl,
        displaySub,
        skillHash: extra.skillHash,
        name: displayName,
        category: "Community",
        summary_en: "Agent Skill reviewed on-chain by Sybil-proof .ai handles.",
        summary_zh: "由链上唯一 .ai 身份评审的 Agent Skill。",
        onChainStatus: "ok",
        safeCount: extra.safeCount,
        cautionCount: extra.cautionCount,
        dangerCount: extra.dangerCount,
        totalReviews: extra.totalReviews,
        trustScoreBps: extra.trustScoreBps,
        riskLevel: extra.riskLevel,
        riskMeta: extra.riskMeta,
        lastReviewedAt: extra.lastReviewedAt,
      });
    }
    skills.sort((a, b) => b.totalReviews - a.totalReviews);

    const ttl = onChainAvailable ? 15_000 : 5_000;
    return this._setCached("directory", { onChainAvailable, contracts, skills }, ttl);
  }
}
