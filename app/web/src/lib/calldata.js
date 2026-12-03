export const PINNED_MAINNET_REGISTRY = "0x562da67F4aD49986F2e61Fa8758FCCC9323B34fA";
export const SELECTOR_REVIEW_CONTRACT = "69593db3";
export const SELECTOR_REVIEW_SKILL = "6fc4834b";
export const FIXED_BAW_EXECUTE_TEMPLATE =
  "baw contract-call execute --requestId <REQUEST_ID_FROM_PREVIEW> --json";

const UTF8_ENCODER = new TextEncoder();
const STRICT_UTF8_DECODER = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

const KECCAK_MASK64 = 0xffffffffffffffffn;
const KECCAK_RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const KECCAK_ROTL = [
  0, 1, 62, 28, 27,
  36, 44, 6, 55, 20,
  3, 10, 43, 25, 39,
  41, 45, 15, 21, 8,
  18, 2, 61, 56, 14,
];

function rotl64(val, shift) {
  if (shift === 0) return val;
  const s = BigInt(shift);
  return ((val << s) | (val >> (64n - s))) & KECCAK_MASK64;
}

function keccakF1600(s) {
  const c = new Array(5);
  const d = new Array(5);
  const b = new Array(25);
  for (let round = 0; round < 24; round++) {
    for (let x = 0; x < 5; x++) {
      c[x] = s[x] ^ s[x + 5] ^ s[x + 10] ^ s[x + 15] ^ s[x + 20];
    }
    for (let x = 0; x < 5; x++) {
      d[x] = c[(x + 4) % 5] ^ rotl64(c[(x + 1) % 5], 1);
    }
    for (let i = 0; i < 25; i++) {
      s[i] = (s[i] ^ d[i % 5]) & KECCAK_MASK64;
    }
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        const idx = x + 5 * y;
        const nx = y;
        const ny = (2 * x + 3 * y) % 5;
        b[nx + 5 * ny] = rotl64(s[idx], KECCAK_ROTL[idx]);
      }
    }
    for (let y = 0; y < 5; y++) {
      const base = 5 * y;
      for (let x = 0; x < 5; x++) {
        s[base + x] =
          (b[base + x] ^ ((~b[base + ((x + 1) % 5)] & KECCAK_MASK64) & b[base + ((x + 2) % 5)])) &
          KECCAK_MASK64;
      }
    }
    s[0] = (s[0] ^ KECCAK_RC[round]) & KECCAK_MASK64;
  }
}

/**
 * Standard Ethereum Keccak-256 (0x01 domain separator, NOT NIST SHA3-256).
 */
export function keccak256Utf8(str) {
  const input = UTF8_ENCODER.encode(String(str ?? ""));
  const rate = 136;
  const s = new Array(25).fill(0n);

  const blockCount = Math.floor(input.length / rate) + 1;
  const padded = new Uint8Array(blockCount * rate);
  padded.set(input);
  padded[input.length] ^= 0x01;
  padded[padded.length - 1] ^= 0x80;

  for (let off = 0; off < padded.length; off += rate) {
    for (let lane = 0; lane < 17; lane++) {
      const base = off + lane * 8;
      let v = 0n;
      for (let k = 7; k >= 0; k--) {
        v = (v << 8n) | BigInt(padded[base + k]);
      }
      s[lane] ^= v;
    }
    keccakF1600(s);
  }

  let hex = "0x";
  for (let lane = 0; lane < 4; lane++) {
    let v = s[lane];
    for (let k = 0; k < 8; k++) {
      hex += Number(v & 0xffn).toString(16).padStart(2, "0");
      v >>= 8n;
    }
  }
  return hex;
}

export function utf8ByteLength(str) {
  return UTF8_ENCODER.encode(String(str || "")).length;
}

export function shortAddr(addr) {
  if (!addr || addr.length < 14) return addr || "";
  return `${addr.slice(0, 8)}…${addr.slice(-6)}`;
}

export function precheckContractAddressClient(rawVal, lang = "en") {
  const trimmed = String(rawVal || "").trim();
  if (!/^0x[a-fA-F0-9]{40}$/.test(trimmed)) {
    throw new Error(
      lang === "zh"
        ? "无效的 BSC 合约地址（须为 0x 开头 42 位十六进制地址）"
        : "Invalid BSC contract address (must be 0x + 40 hex chars)",
    );
  }
  return trimmed;
}

export function precheckSkillUrlClient(rawUrl, lang = "en") {
  let u;
  try {
    u = new URL(String(rawUrl || "").trim());
  } catch {
    throw new Error(lang === "zh" ? "无效的 HTTPS URL 格式" : "Invalid HTTPS URL format");
  }
  if (u.protocol !== "https:") {
    throw new Error(lang === "zh" ? "仅允许公开 HTTPS 协议的 Skill 链接" : "Only public HTTPS Skill URLs are allowed");
  }
  if (u.username || u.password) {
    throw new Error(
      lang === "zh"
        ? "已拦截：URL 包含凭据（user:pass@），为防泄露未发送到服务端"
        : "Blocked locally: URL contains credentials (user:pass@) and was not sent",
    );
  }
  if (u.port && u.port !== "443") {
    throw new Error(lang === "zh" ? "仅允许标准 HTTPS 443 端口" : "Only default HTTPS port 443 is allowed");
  }
  if (u.search) {
    throw new Error(
      lang === "zh"
        ? "已拦截：Skill URL 不能包含查询参数（防止签名/Token 参数泄露或写入链上）"
        : "Blocked locally: Skill URLs must not contain query parameters",
    );
  }
  u.search = "";
  u.hash = "";
  return u.toString();
}

function hexToBytes(hexStr) {
  if (typeof hexStr !== "string" || !/^0x[0-9a-fA-F]+$/.test(hexStr) || hexStr.length % 2 !== 0) {
    throw new Error("Malformed hex calldata");
  }
  const clean = hexStr.slice(2);
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes) {
  let s = "0x";
  for (let i = 0; i < bytes.length; i++) {
    s += bytes[i].toString(16).padStart(2, "0");
  }
  return s;
}

function readWordUint(data, wordIndex) {
  const start = wordIndex * 32;
  if (start + 32 > data.length) throw new Error("Calldata truncated");
  let val = 0n;
  for (let i = 0; i < 32; i++) {
    val = (val << 8n) | BigInt(data[start + i]);
  }
  return val;
}

function readWordUint8(data, wordIndex) {
  const val = readWordUint(data, wordIndex);
  if (val > 255n) throw new Error("uint8 out of bounds in calldata");
  return Number(val);
}

function readWordAddress(data, wordIndex) {
  const start = wordIndex * 32;
  if (start + 32 > data.length) throw new Error("Calldata truncated");
  for (let i = 0; i < 12; i++) {
    if (data[start + i] !== 0) throw new Error("Non-zero padding in ABI address");
  }
  return bytesToHex(data.subarray(start + 12, start + 32));
}

function readAbiStringAtOffset(data, offsetBytes) {
  const off = Number(offsetBytes);
  if (!Number.isSafeInteger(off) || off < 0 || off + 32 > data.length || off % 32 !== 0) {
    throw new Error("Invalid ABI string offset");
  }
  let lenBig = 0n;
  for (let i = 0; i < 32; i++) {
    lenBig = (lenBig << 8n) | BigInt(data[off + i]);
  }
  const len = Number(lenBig);
  const paddedLen = Math.ceil(len / 32) * 32;
  const strStart = off + 32;
  const endOffset = strStart + paddedLen;
  if (!Number.isSafeInteger(len) || len < 0 || endOffset > data.length) {
    throw new Error("Invalid ABI string length");
  }
  for (let i = strStart + len; i < endOffset; i++) {
    if (data[i] !== 0) throw new Error("Non-zero ABI string right-padding");
  }
  const value = STRICT_UTF8_DECODER.decode(data.subarray(strStart, strStart + len));
  return { value, endOffset };
}

function encodeWordUint(num) {
  const out = new Uint8Array(32);
  let v = BigInt(num);
  for (let i = 31; i >= 0; i--) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

function encodeWordAddress(addr) {
  const clean = String(addr || "").trim();
  if (!/^0x[a-fA-F0-9]{40}$/.test(clean)) throw new Error("Invalid address for ABI encoding");
  const out = new Uint8Array(32);
  out.set(hexToBytes(clean), 12);
  return out;
}

function encodeAbiStringSegment(str) {
  const bytes = UTF8_ENCODER.encode(String(str ?? ""));
  const paddedLen = Math.ceil(bytes.length / 32) * 32;
  const out = new Uint8Array(32 + paddedLen);
  out.set(encodeWordUint(bytes.length), 0);
  out.set(bytes, 32);
  return out;
}

function concatUint8Arrays(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/**
 * Pure-JS local ABI encoder for reviewContract / reviewSkill so draft notes and
 * optional 'from' addresses never leave the browser.
 */
export function encodeReviewCalldataLocally({ kind, targetRef, verdict, reasonCode, note }) {
  const noteSeg = encodeAbiStringSegment(note);
  if (kind === "contract") {
    const raw = concatUint8Arrays([
      hexToBytes(`0x${SELECTOR_REVIEW_CONTRACT}`),
      encodeWordAddress(targetRef),
      encodeWordUint(verdict),
      encodeWordUint(reasonCode),
      encodeWordUint(128),
      noteSeg,
    ]);
    return {
      to: PINNED_MAINNET_REGISTRY,
      value: "0",
      calldata: bytesToHex(raw),
    };
  }
  const skillHashHex = keccak256Utf8(targetRef);
  const uriSeg = encodeAbiStringSegment(targetRef);
  const raw = concatUint8Arrays([
    hexToBytes(`0x${SELECTOR_REVIEW_SKILL}`),
    hexToBytes(skillHashHex),
    encodeWordUint(160),
    encodeWordUint(verdict),
    encodeWordUint(reasonCode),
    encodeWordUint(160 + uriSeg.length),
    uriSeg,
    noteSeg,
  ]);
  return {
    to: PINNED_MAINNET_REGISTRY,
    value: "0",
    skillHash: skillHashHex,
    calldata: bytesToHex(raw),
  };
}

/**
 * Independently decode and verify returned calldata & target registry against
 * user-input-derived target, locally computed Keccak-256 skillHash, and form inputs.
 */
export function decodeAndVerifyReviewCalldata(expected, responseData, config) {
  if (!config || config.writesEnabled !== true) {
    throw new Error("On-chain review writes are currently disabled by service configuration");
  }
  const to = String(responseData?.to || "");
  if (!/^0x[a-fA-F0-9]{40}$/.test(to)) {
    throw new Error("Missing or invalid registry address");
  }
  if (to.toLowerCase() !== PINNED_MAINNET_REGISTRY.toLowerCase()) {
    throw new Error("Registry address does not match pinned BSC mainnet TrustLensRegistry");
  }
  if (
    !config.registryContract ||
    to.toLowerCase() !== config.registryContract.toLowerCase()
  ) {
    throw new Error("Registry address mismatch with /api/config");
  }
  if (String(responseData?.value ?? "") !== "0") {
    throw new Error("Transaction value must be 0");
  }

  const raw = hexToBytes(responseData?.calldata);
  if (raw.length < 4 + 32 * 4) throw new Error("Calldata too short");
  const selector = bytesToHex(raw.subarray(0, 4)).slice(2).toLowerCase();
  const body = raw.subarray(4);

  if (expected.kind === "contract") {
    if (selector !== SELECTOR_REVIEW_CONTRACT) {
      throw new Error("Unexpected function selector (expected reviewContract)");
    }
    const targetAddr = readWordAddress(body, 0);
    const verdict = readWordUint8(body, 1);
    const reasonCode = readWordUint8(body, 2);
    const noteOff = readWordUint(body, 3);
    if (noteOff !== 128n) throw new Error("Unexpected dynamic offset in reviewContract");
    const { value: note, endOffset } = readAbiStringAtOffset(body, noteOff);
    if (endOffset !== body.length) throw new Error("Unexpected trailing bytes in reviewContract calldata");

    if (targetAddr.toLowerCase() !== expected.targetRef.toLowerCase()) {
      throw new Error("Decoded contract address does not match requested target");
    }
    if (verdict !== expected.verdict || reasonCode !== expected.reasonCode || note !== expected.note) {
      throw new Error("Decoded review parameters do not match form input");
    }

    return Object.freeze({
      kind: "contract",
      to: PINNED_MAINNET_REGISTRY,
      value: "0",
      targetRef: expected.targetRef,
      verdict,
      reasonCode,
      note,
      calldata: responseData.calldata,
    });
  }

  if (selector !== SELECTOR_REVIEW_SKILL) {
    throw new Error("Unexpected function selector (expected reviewSkill)");
  }
  if (body.length < 32 * 5) throw new Error("reviewSkill calldata truncated");
  const skillHash = bytesToHex(body.subarray(0, 32)).toLowerCase();
  const uriOff = readWordUint(body, 1);
  const verdict = readWordUint8(body, 2);
  const reasonCode = readWordUint8(body, 3);
  const noteOff = readWordUint(body, 4);
  if (uriOff !== 160n) throw new Error("Unexpected URI offset in reviewSkill");
  const { value: skillUri, endOffset: uriEnd } = readAbiStringAtOffset(body, uriOff);
  if (Number(noteOff) !== uriEnd) throw new Error("Unexpected note offset in reviewSkill");
  const { value: note, endOffset: finalEnd } = readAbiStringAtOffset(body, noteOff);
  if (finalEnd !== body.length) throw new Error("Unexpected trailing bytes in reviewSkill calldata");

  const localExpectedHash = keccak256Utf8(expected.targetRef).toLowerCase();
  if (skillHash !== localExpectedHash) {
    throw new Error("Decoded skillHash does not match local Keccak-256(URL)");
  }
  if (skillUri !== expected.targetRef) {
    throw new Error("Decoded skillUri does not match requested Skill URL");
  }
  if (verdict !== expected.verdict || reasonCode !== expected.reasonCode || note !== expected.note) {
    throw new Error("Decoded Skill review parameters do not match form input");
  }

  return Object.freeze({
    kind: "skill",
    to: PINNED_MAINNET_REGISTRY,
    value: "0",
    targetRef: skillUri,
    skillHash,
    verdict,
    reasonCode,
    note,
    calldata: responseData.calldata,
  });
}

export function buildLocalVerifiedBawPreview(snapshot, validFromAddr, lang = "en") {
  const fromToken = validFromAddr || "<YOUR_AGENTIC_WALLET_BSC_ADDR>";
  const cmd = `baw contract-call preview --binanceChainId 56 --from ${fromToken} --to ${snapshot.to} --value 0 --inputData ${snapshot.calldata} --json`;
  if (validFromAddr) return cmd;
  const prefix =
    lang === "zh"
      ? "# 请先在上方填入你的 0x BSC 地址，再运行以下本地生成的预览命令：\n"
      : "# Fill in your 0x BSC address above before running this locally constructed preview command:\n";
  return prefix + cmd;
}
