const PINNED_MAINNET_REGISTRY = "0x562da67F4aD49986F2e61Fa8758FCCC9323B34fA";
const SELECTOR_REVIEW_CONTRACT = "69593db3";
const SELECTOR_REVIEW_SKILL = "6fc4834b";
const FIXED_BAW_EXECUTE_TEMPLATE = "baw contract-call execute --requestId <REQUEST_ID_FROM_PREVIEW> --json";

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
        s[base + x] = (b[base + x] ^ ((~b[base + ((x + 1) % 5)] & KECCAK_MASK64) & b[base + ((x + 2) % 5)])) & KECCAK_MASK64;
      }
    }
    s[0] = (s[0] ^ KECCAK_RC[round]) & KECCAK_MASK64;
  }
}

/**
 * Standard Ethereum Keccak-256 (0x01 domain separator, NOT NIST SHA3-256).
 */
function keccak256Utf8(str) {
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

const I18N = {
  zh: {
    nav_contract: "链上合约",
    hero_title: "防女巫链上安全避坑雷达",
    hero_lead:
      "1 个实名 <code>.ai</code> = 1 票反水军安全评审。输入任意 BSC 合约地址或 Agent Skill 链接，实时查看链上静态体检与真实人类社区共识，同时支持 AI Agent 交互前自动查询避坑。",
    tab_contract: "BSC 合约",
    tab_skill: "Agent Skill",
    btn_inspect: "立即体检",
    stat_sentinels: "已验证 .ai 哨兵",
    stat_reviews: "链上真实评审",
    stat_targets: "覆盖合约与 Skill",
    stat_rebate: "Gas 补贴池余额",
    dossier_loading: "正在读取链上实时数据…",
    section_community: ".ai 真实人类社区共识",
    section_auto: "链上自动静态体检",
    section_reviews: "实名 .ai 评审记录",
    privacy_note: "按首次评审倒序 · 仅展示 .ai 句柄（交易地址链上公开，不提供反查）",
    verdict_safe: "安全",
    verdict_caution: "谨慎",
    verdict_danger: "高危避坑",
    verdict_total: "总票数",
    submit_title: "提交你的 .ai 安全评审",
    ownerless_tag: "0 管理员权限 · 1 ID 1 票",
    submit_intro:
      "持有币安实名 Agent ID（.ai）即可上链投票，同一目标随时可改票但不重复计数，零转账金额、无代币授权（仅需少量 Gas）。",
    submit_intro_rebate:
      "持有实名 .ai 即可上链投票（1 ID 1 票、零转账金额、无代币授权）。当前补贴池余额 {pool} BNB，每个 .ai 至多成功领取一次 {per} BNB 补贴；池空或收款失败时可在后续评审自动重试。",
    field_verdict: "安全结论（请手动选择）",
    field_reason: "核心依据",
    field_note: "简短说明（可选，直接永久上链公开）",
    exec_baw: "Agentic Wallet (CLI / Agent)",
    exec_wallet: "浏览器 EVM 钱包",
    field_from_addr: "你的 Agentic Wallet BSC 地址（可选，需 0x 开头 42 位地址）",
    cmd_preview_label: "第 1 步：安全预览交易（必填，由本地已核对 calldata 生成）",
    cmd_execute_label: "第 2 步：核对预览无误后执行",
    cmd_agent_label: "或直接发给 OpenClaw / Claude Code",
    btn_copy: "复制",
    btn_copied: "已复制",
    wallet_hint:
      "适用于在浏览器钱包中持有 .ai 的用户。提交前会在本地计算 Skill Keccak-256、解码核对 calldata 与固定主网合约地址，并校验当前钱包是否持有实名 Agent ID。",
    btn_wallet_submit: "连接钱包并上链提交评审",
    dir_title: "热门合约与 Skill 安全台账",
    dir_contracts: "BSC 合约",
    dir_skills: "Agent Skills",
    col_target: "对象",
    col_category: "分类",
    col_verdicts: "安全 / 谨慎 / 高危",
    col_status: "社区状态",
    btn_inspect_row: "查看体检",
    agent_title: "让 AI Agent 在每次交易前自动避坑",
    agent_desc:
      "将 TrustLens SKILL.md 接入 OpenClaw、Claude Code 或任何兼容 Agentic Wallet 的客户端，AI 在调用陌生 BSC 合约前自动读取链上真实 .ai 人类社区评分与静态风险标记。",
    btn_open_skill: "查看 SKILL.md",
    btn_open_abi: "导出合约 ABI",
    footer_ownerless: "无管理员权限 · 源码开源可验证",
    footer_disclaimer:
      "风险提示：社区评审与静态扫描结果仅供安全参考，不构成任何投资或交易建议。链上交互前请务必独立核对交易参数。",
    empty_reviews: "暂未收到实名 .ai 评审，欢迎在右侧提交第一条链上判断。",
    reviews_unavailable: "评审明细读取暂不可用（链上汇总票数已正常加载）。",
    auto_clean: "静态检查未见高危",
    auto_no_hits: "规则未命中（非安全背书）",
    auto_incomplete: "检查不完整",
    auto_caution: "发现需关注权限/特征",
    auto_danger: "发现高危风险特征",
    no_flags: "未检出高危字节码或危险管理员权限。",
    no_skill_hits: "未命中已知红线规则（不构成安装或执行授权，请独立核对原文）。",
    skill_url_bound_note: "注：社区票数绑定该规范 HTTPS URL 的历史评价，不代表当前抓取版本已获独立复核；如需版本级背书请使用固定 Commit 链接。",
    not_deployed_warn: "合约待部署上链（当前支持完整只读体检与命令预览）。",
    encoding_pending: "# 正在编码并本地解码核对交易参数…",
    select_verdict_first: "# 请先在上方手动选择「安全 / 谨慎 / 高危避坑」结论",
    note_undecodable: "（链上备注字节无法按 UTF-8 解码）",
  },
  en: {
    nav_contract: "Contract",
    hero_title: "Sybil-Proof Safety Radar for BSC",
    hero_lead:
      "1 KYC <code>.ai</code> = 1 human safety verdict. Inspect any BSC smart contract or Agent Skill URL for live on-chain checks and bot-resistant human consensus — built for both humans and AI Agents.",
    tab_contract: "BSC Contract",
    tab_skill: "Agent Skill",
    btn_inspect: "Inspect",
    stat_sentinels: "Verified .ai Sentinels",
    stat_reviews: "On-Chain Verdicts",
    stat_targets: "Targets Indexed",
    stat_rebate: "Gas Rebate Pool",
    dossier_loading: "Loading live chain data…",
    section_community: "Verified .ai Human Consensus",
    section_auto: "Automated On-Chain & Static Inspection",
    section_reviews: "Verified .ai Verdicts",
    privacy_note: "Ordered by first review · Displays .ai handle only (tx sender is public on-chain; no reverse lookup)",
    verdict_safe: "Safe",
    verdict_caution: "Caution",
    verdict_danger: "Danger",
    verdict_total: "Total",
    submit_title: "Submit Your .ai Verdict",
    ownerless_tag: "0 Admin Powers · 1 ID = 1 Vote",
    submit_intro:
      "Any verified .ai holder can record one updatable on-chain verdict per target. Zero value transferred, no token approvals (gas only).",
    submit_intro_rebate:
      "Any verified .ai holder can vote (1 ID = 1 verdict, zero value transferred, no token approvals). Rebate pool: {pool} BNB (up to one {per} BNB rebate per .ai handle; retries on a later review if empty or receive fails).",
    field_verdict: "Safety Verdict (select explicitly)",
    field_reason: "Primary Reason",
    field_note: "Short Note (optional, permanently stored on-chain)",
    exec_baw: "Agentic Wallet (CLI / Agent)",
    exec_wallet: "Browser EVM Wallet",
    field_from_addr: "Your Agentic Wallet BSC Address (optional, 0x... 42-char address)",
    cmd_preview_label: "Step 1: Preview transaction (required, built locally from verified calldata)",
    cmd_execute_label: "Step 2: Execute after verifying preview",
    cmd_agent_label: "Or send directly to OpenClaw / Claude Code",
    btn_copy: "Copy",
    btn_copied: "Copied",
    wallet_hint:
      "For users holding their .ai in a browser EVM wallet. Locally computes Skill Keccak-256, decodes and verifies calldata against the pinned mainnet registry, and checks Agent ID ownership before signing.",
    btn_wallet_submit: "Connect Wallet & Submit On-Chain",
    dir_title: "Ecosystem & Skill Safety Ledger",
    dir_contracts: "BSC Contracts",
    dir_skills: "Agent Skills",
    col_target: "Target",
    col_category: "Category",
    col_verdicts: "Safe / Caution / Danger",
    col_status: "Consensus",
    btn_inspect_row: "Inspect",
    agent_title: "Pre-Execution Protection for AI Agents",
    agent_desc:
      "Install TrustLens SKILL.md into OpenClaw, Claude Code, or any Agentic Wallet workflow so your agent checks real .ai human safety signals before touching unfamiliar BSC contracts.",
    btn_open_skill: "View SKILL.md",
    btn_open_abi: "Contract ABI",
    footer_ownerless: "Ownerless · Open Source",
    footer_disclaimer:
      "Notice: Community verdicts and automated scans are informational safety signals, not financial advice. Always verify transaction details independently.",
    empty_reviews: "No verified .ai verdicts yet. Be the first sentinel to review this target on the right.",
    reviews_unavailable: "Individual review list is temporarily unavailable (aggregate counts loaded above).",
    auto_clean: "No high-risk static flags",
    auto_no_hits: "No red-line hits (not an endorsement)",
    auto_incomplete: "Incomplete check",
    auto_caution: "Privileged features detected",
    auto_danger: "High-risk signals detected",
    no_flags: "No high-risk opcodes or privileged admin mutators detected.",
    no_skill_hits: "No known red-line rules matched (not an authorization to install or execute; review source independently).",
    skill_url_bound_note: "Note: Community votes apply to this canonical URL's history, not a cryptographic snapshot of the current file. Pin an immutable commit URL for version-specific endorsement.",
    not_deployed_warn: "Contract deployment pending (live inspection and CLI preview are active).",
    encoding_pending: "# Encoding and locally verifying calldata…",
    select_verdict_first: "# Select Safe, Caution, or Danger above before preparing a transaction",
    note_undecodable: "(On-chain note bytes are not valid UTF-8)",
  },
};

const state = {
  lang: localStorage.getItem("trustlens_lang") || "zh",
  mode: "contract", // "contract" | "skill"
  dirTab: "contracts",
  config: null,
  stats: null,
  directory: { onChainAvailable: true, contracts: [], skills: [] },
  currentReport: null,
  verifiedTarget: null, // { kind, targetRef, skillHash } derived from user input and verified locally
  selectedVerdict: null, // Require explicit user choice (1 | 2 | 3)
  inspectSeq: 0,
  encodeSeq: 0,
  formVersion: 0,
  encodedSnapshot: null,
  walletEventsWired: false,
  submittingWalletTx: false,
};

const $ = (id) => document.getElementById(id);
const UTF8_ENCODER = new TextEncoder();
const STRICT_UTF8_DECODER = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function t(key) {
  return (I18N[state.lang] && I18N[state.lang][key]) || I18N.en[key] || key;
}

function utf8ByteLength(str) {
  return UTF8_ENCODER.encode(String(str || "")).length;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function shortAddr(addr) {
  if (!addr || addr.length < 14) return addr || "";
  return `${addr.slice(0, 8)}…${addr.slice(-6)}`;
}

function formatTime(unixSec) {
  if (!unixSec) return "—";
  const d = new Date(unixSec * 1000);
  return d.toLocaleString(state.lang === "zh" ? "zh-CN" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function precheckContractAddressClient(rawVal) {
  const trimmed = String(rawVal || "").trim();
  if (!/^0x[a-fA-F0-9]{40}$/.test(trimmed)) {
    throw new Error(state.lang === "zh" ? "无效的 BSC 合约地址（须为 0x 开头 42 位地址）" : "Invalid BSC contract address");
  }
  return trimmed;
}

function precheckSkillUrlClient(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || "").trim());
  } catch {
    throw new Error(state.lang === "zh" ? "无效的 HTTPS URL 格式" : "Invalid HTTPS URL format");
  }
  if (u.protocol !== "https:") {
    throw new Error(state.lang === "zh" ? "仅允许公开 HTTPS 协议的 Skill 链接" : "Only public HTTPS Skill URLs are allowed");
  }
  if (u.username || u.password) {
    throw new Error(
      state.lang === "zh"
        ? "已拦截：URL 包含凭据（user:pass@），为防泄露未发送到服务端"
        : "Blocked locally: URL contains credentials (user:pass@) and was not sent",
    );
  }
  if (u.port && u.port !== "443") {
    throw new Error(state.lang === "zh" ? "仅允许标准 HTTPS 443 端口" : "Only default HTTPS port 443 is allowed");
  }
  if (u.search) {
    throw new Error(
      state.lang === "zh"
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
function encodeReviewCalldataLocally({ kind, targetRef, verdict, reasonCode, note }) {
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
function decodeAndVerifyReviewCalldata(expected, responseData) {
  if (!state.config || state.config.writesEnabled !== true) {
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
    !state.config.registryContract ||
    to.toLowerCase() !== state.config.registryContract.toLowerCase()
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

/**
 * Construct CLI commands strictly from locally verified snapshot fields,
 * ignoring any raw command strings returned by the API.
 */
function buildLocalVerifiedBawPreview(snapshot, validFromAddr) {
  const fromToken = validFromAddr || "<YOUR_AGENTIC_WALLET_BSC_ADDR>";
  const cmd = `baw contract-call preview --binanceChainId 56 --from ${fromToken} --to ${snapshot.to} --value 0 --inputData ${snapshot.calldata} --json`;
  if (validFromAddr) return cmd;
  const prefix = state.lang === "zh"
    ? "# 请先在上方填入你的 0x BSC 地址，再运行以下本地生成的预览命令：\n"
    : "# Fill in your 0x BSC address above before running this locally constructed preview command:\n";
  return prefix + cmd;
}

function setAllCopyButtonsEnabled(enabled) {
  document.querySelectorAll(".copy-btn").forEach((btn) => {
    btn.disabled = !enabled;
  });
}

function renderTxSummary(snapshot, errorMsg = null) {
  const box = $("wallet-tx-summary");
  if (!box) return;
  if (errorMsg) {
    box.textContent = errorMsg;
    box.classList.remove("hidden");
    return;
  }
  if (!snapshot) {
    box.textContent = "";
    box.classList.add("hidden");
    return;
  }
  const vLabel = state.lang === "zh"
    ? { 1: "安全 (1)", 2: "谨慎 (2)", 3: "高危避坑 (3)" }[snapshot.verdict]
    : { 1: "Safe (1)", 2: "Caution (2)", 3: "Danger (3)" }[snapshot.verdict];
  const lines = state.lang === "zh"
    ? [
        `待签名目标（已本地解码校验）：${snapshot.targetRef}`,
        `评审结论：${vLabel} · 依据码 ${snapshot.reasonCode}`,
        `上链备注：${snapshot.note || "（空）"}`,
        `转账金额：0 BNB（无代币授权，仅消耗 Gas）`,
        snapshot.kind === "skill"
          ? `主网合约：${snapshot.to}（完整 Skill URL 将永久公开上链）`
          : `主网合约：${snapshot.to}`,
      ]
    : [
        `Target (locally decoded & verified): ${snapshot.targetRef}`,
        `Verdict: ${vLabel} · Reason ${snapshot.reasonCode}`,
        `On-chain note: ${snapshot.note || "(empty)"}`,
        `Value: 0 BNB (no token approvals, gas only)`,
        snapshot.kind === "skill"
          ? `Registry: ${snapshot.to} (full Skill URL is stored publicly on-chain)`
          : `Registry: ${snapshot.to}`,
      ];
  if (snapshot.kind === "skill" && state.currentReport?.fetchStatus !== "ok") {
    lines.push(
      state.lang === "zh"
        ? "注意：本次未能成功抓取 Skill 文档原文，请仅在你已通过其他途径核对后再投票。"
        : "Warning: Skill document could not be fetched; submit only if you verified it independently.",
    );
  }
  box.textContent = lines.join("\n");
  box.classList.remove("hidden");
}

function invalidatePendingTx(reasonText = "") {
  state.formVersion++;
  state.encodeSeq++;
  state.encodedSnapshot = null;
  $("btn-wallet-submit").disabled = true;
  setAllCopyButtonsEnabled(false);
  $("cmd-execute").textContent = "—";
  if (reasonText) {
    $("cmd-preview").textContent = reasonText;
    $("cmd-agent").textContent = "—";
    renderTxSummary(null, reasonText.replace(/^#\s*/, ""));
  } else {
    $("cmd-preview").textContent = t("encoding_pending");
    $("cmd-agent").textContent = "—";
    renderTxSummary(null, null);
  }
}

function clearDossier(titleText) {
  $("dossier-title").textContent = titleText;
  $("dossier-meta").innerHTML = "";
  const badge = $("dossier-risk-badge");
  badge.className = "status-badge badge-neutral";
  badge.textContent = "—";
  $("count-safe").textContent = "—";
  $("count-caution").textContent = "—";
  $("count-danger").textContent = "—";
  $("count-total").textContent = "—";
  $("trust-score-text").textContent = "—";
  $("meter-safe").style.width = "0%";
  $("meter-caution").style.width = "0%";
  $("meter-danger").style.width = "0%";
  $("skill-url-note").classList.add("hidden");
  $("auto-level-chip").className = "auto-chip badge-neutral";
  $("auto-level-chip").textContent = "—";
  $("facts-grid").innerHTML = "";
  $("signals-list").innerHTML = "";
  $("reviews-list").innerHTML = "";
}

function formatCommunityBadgeText(comm) {
  const total = comm.reviewCount || 0;
  if (total === 1) {
    if (comm.safeCount === 1) return state.lang === "zh" ? "1 位 .ai 投安全票" : "1 .ai Safe vote";
    if (comm.cautionCount === 1) return state.lang === "zh" ? "1 位 .ai 投谨慎票" : "1 .ai Caution vote";
    if (comm.dangerCount === 1) return state.lang === "zh" ? "1 位 .ai 投高危票" : "1 .ai Danger vote";
  }
  return state.lang === "zh" ? comm.riskMeta?.zh || "待社区评审" : comm.riskMeta?.en || "Unreviewed";
}

function applyTranslations() {
  document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "en";
  $("lang-toggle").textContent = state.lang === "zh" ? "EN" : "中文";
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    const val = t(key);
    if (val.includes("<code>")) el.innerHTML = val;
    else el.textContent = val;
  });
  renderReasons();
  renderRebateBanner();
  renderQuickPicks();
  renderDirectory();
  if (state.currentReport) renderDossier(state.currentReport);
  if (state.encodedSnapshot) renderTxSummary(state.encodedSnapshot);
  refreshCalldata();
}

function renderReasons() {
  const sel = $("reason-select");
  const prev = sel.value || "1";
  const reasons = state.config?.reasons || [];
  sel.innerHTML = reasons
    .map((r) => `<option value="${r.code}">${escapeHtml(state.lang === "zh" ? r.zh : r.en)}</option>`)
    .join("");
  sel.value = prev;
}

function renderRebateBanner() {
  const el = $("rebate-banner");
  const st = state.stats;
  if (st && st.deployed && Number(st.rebatePoolBalanceBnb) >= Number(st.rebatePerSentinelBnb)) {
    el.textContent = t("submit_intro_rebate")
      .replace("{pool}", Number(st.rebatePoolBalanceBnb).toFixed(4))
      .replace("{per}", st.rebatePerSentinelBnb);
  } else {
    el.textContent = t("submit_intro");
  }
}

function renderStats() {
  const st = state.stats;
  if (!st) {
    $("stat-sentinels").textContent = "—";
    $("stat-reviews").textContent = "—";
    $("stat-targets").textContent = "—";
    $("stat-rebate").textContent = "—";
    renderRebateBanner();
    return;
  }
  $("stat-sentinels").textContent = String(st.uniqueSentinels ?? "—");
  $("stat-reviews").textContent = String(st.totalReviews ?? "—");
  $("stat-targets").textContent = String(
    Math.max(st.totalTargets ?? 0, (state.directory.contracts?.length || 0) + (state.directory.skills?.length || 0)),
  );
  $("stat-rebate").textContent = st.rebatePoolBalanceBnb !== undefined
    ? `${Number(st.rebatePoolBalanceBnb).toFixed(4)} BNB`
    : "—";
  renderRebateBanner();
}

function renderQuickPicks() {
  const box = $("quick-picks");
  const items = state.mode === "contract"
    ? (state.directory.contracts || []).slice(0, 4).map((c) => ({ label: c.name, val: c.address }))
    : (state.directory.skills || [])
        .filter((s) => s.verifiedUrl && s.url)
        .slice(0, 3)
        .map((s) => ({ label: s.name, val: s.url }));

  box.innerHTML = items
    .map(
      (it) =>
        `<button type="button" class="pick-chip" data-val="${escapeHtml(it.val)}">${escapeHtml(it.label)}</button>`,
    )
    .join("");

  box.querySelectorAll(".pick-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = btn.getAttribute("data-val");
      $("inspect-input").value = val;
      runInspection(val);
    });
  });
}

function riskBadgeClass(riskLevel) {
  if (riskLevel === 1) return "badge-safe";
  if (riskLevel === 2) return "badge-caution";
  if (riskLevel === 3) return "badge-danger";
  return "badge-neutral";
}

function autoLevelClass(level) {
  if (level === "clean") return "badge-safe";
  if (level === "no_hits" || level === "incomplete") return "badge-neutral";
  if (level === "caution") return "badge-caution";
  if (level === "danger") return "badge-danger";
  return "badge-neutral";
}

function renderDirectory() {
  const tbody = $("directory-tbody");
  const rows = state.dirTab === "contracts" ? state.directory.contracts : state.directory.skills;
  if (!rows || !rows.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="empty-state">—</td></tr>`;
    return;
  }

  tbody.innerHTML = rows
    .map((item) => {
      const isContractRow = state.dirTab === "contracts";
      const clickable = isContractRow || Boolean(item.verifiedUrl && item.url);
      const targetVal = isContractRow ? item.address : (item.url || "");
      const sub = isContractRow
        ? shortAddr(item.address)
        : (item.verifiedUrl && item.url ? item.url.replace(/^https:\/\//, "") : (item.displaySub || shortAddr(item.skillHash)));
      const statusText = item.onChainStatus === "unavailable"
        ? (state.lang === "zh" ? item.riskMeta.zh : item.riskMeta.en)
        : formatCommunityBadgeText({
            reviewCount: item.totalReviews,
            safeCount: item.safeCount,
            cautionCount: item.cautionCount,
            dangerCount: item.dangerCount,
            riskMeta: item.riskMeta,
          });
      const votesHtml = item.onChainStatus === "unavailable"
        ? `<span class="vote-tri">— / — / —</span>`
        : `<span class="vote-tri">
              <span class="s">${item.safeCount}</span> /
              <span class="c">${item.cautionCount}</span> /
              <span class="d">${item.dangerCount}</span>
           </span>`;
      const actionHtml = clickable
        ? `<span class="nav-link">${escapeHtml(t("btn_inspect_row"))} →</span>`
        : `<span class="row-sub">${escapeHtml(state.lang === "zh" ? "非校验 URL" : "Unverified")}</span>`;
      return `
        <tr ${clickable ? `data-kind="${isContractRow ? "contract" : "skill"}" data-val="${escapeHtml(targetVal)}"` : 'class="row-static"'}>
          <td>
            <span class="row-name">${escapeHtml(item.name)}</span>
            <span class="row-sub">${escapeHtml(sub)}</span>
          </td>
          <td><span class="cat-pill">${escapeHtml(item.category)}</span></td>
          <td>${votesHtml}</td>
          <td><span class="status-badge ${riskBadgeClass(item.riskLevel)}">${escapeHtml(statusText)}</span></td>
          <td class="col-action">${actionHtml}</td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll("tr[data-val]").forEach((tr) => {
    tr.addEventListener("click", () => {
      const kind = tr.getAttribute("data-kind");
      const val = tr.getAttribute("data-val");
      setMode(kind);
      $("inspect-input").value = val;
      runInspection(val);
      $("bench").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

function renderDossier(report) {
  $("dossier-error").classList.add("hidden");
  const comm = report.community || {};

  if (report.kind === "contract") {
    const curatedMatch = (state.directory.contracts || []).find(
      (c) => c.address.toLowerCase() === report.address.toLowerCase(),
    );
    const title = report.bscscan?.contractName || curatedMatch?.name || shortAddr(report.address);
    $("dossier-title").textContent = title;
    $("dossier-meta").innerHTML = `
      <span class="addr-code">${escapeHtml(report.address)}</span>
      <a href="${escapeHtml(report.bscscanUrl)}" target="_blank" rel="noopener noreferrer">BscScan ↗</a>
    `;
    $("skill-url-note").classList.add("hidden");
  } else {
    const curatedMatch = (state.directory.skills || []).find((s) => s.url === report.url);
    let hostTitle = report.url;
    try {
      hostTitle = new URL(report.url).hostname;
    } catch {}
    $("dossier-title").textContent = curatedMatch?.name || hostTitle;
    $("dossier-meta").innerHTML = `
      <a class="addr-code" href="${escapeHtml(report.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(report.url)} ↗</a>
      <span class="addr-code">hash: ${escapeHtml(shortAddr(report.skillHash))}</span>
    `;
    $("skill-url-note").textContent = t("skill_url_bound_note");
    $("skill-url-note").classList.remove("hidden");
  }

  const riskBadge = $("dossier-risk-badge");
  const commAvailable = comm.available !== false;
  if (!commAvailable) {
    riskBadge.className = "status-badge badge-neutral";
    riskBadge.textContent = state.lang === "zh" ? "链上社区读取暂不可用" : "Chain community unavailable";
    $("count-safe").textContent = "—";
    $("count-caution").textContent = "—";
    $("count-danger").textContent = "—";
    $("count-total").textContent = "—";
    $("trust-score-text").textContent = "—";
    $("meter-safe").style.width = "0%";
    $("meter-caution").style.width = "0%";
    $("meter-danger").style.width = "0%";
  } else {
    riskBadge.className = `status-badge ${riskBadgeClass(comm.riskLevel || 0)}`;
    riskBadge.textContent = formatCommunityBadgeText(comm);

    const total = comm.reviewCount || 0;
    $("count-safe").textContent = String(comm.safeCount || 0);
    $("count-caution").textContent = String(comm.cautionCount || 0);
    $("count-danger").textContent = String(comm.dangerCount || 0);
    $("count-total").textContent = String(total);
    $("trust-score-text").textContent = total > 0 ? `${(comm.trustScoreBps / 100).toFixed(1)}%` : "—";

    $("meter-safe").style.width = total > 0 ? `${(comm.safeCount / total) * 100}%` : "0%";
    $("meter-caution").style.width = total > 0 ? `${(comm.cautionCount / total) * 100}%` : "0%";
    $("meter-danger").style.width = total > 0 ? `${(comm.dangerCount / total) * 100}%` : "0%";
  }

  const autoLevel = report.kind === "contract"
    ? report.automatedLevel
    : (report.fetchStatus === "ok" && report.scan ? report.scan.automatedLevel : "incomplete");
  const autoChip = $("auto-level-chip");
  autoChip.className = `auto-chip ${autoLevelClass(autoLevel)}`;
  autoChip.textContent = t(`auto_${autoLevel}`);

  const factsGrid = $("facts-grid");
  const signalsList = $("signals-list");
  const facts = [];
  const signals = [];

  if (report.kind === "contract") {
    const verifiedText = !report.isContract
      ? state.lang === "zh" ? "无合约代码（EOA）" : "No Bytecode (EOA)"
      : report.bytecode?.isEip7702Delegation
        ? state.lang === "zh" ? "EIP-7702 委托 EOA" : "EIP-7702 Delegated EOA"
        : report.bscscan?.isVerified === true
          ? state.lang === "zh" ? "已开源验证" : "Verified"
          : report.bscscan?.isVerified === false
            ? state.lang === "zh" ? "未验证源码" : "Unverified"
            : state.lang === "zh" ? "检查不可用" : "Unavailable";

    let proxyText;
    if (report.proxyStatus === "detected") {
      proxyText = state.lang === "zh" ? "是（检测到代理模式）" : "Yes (Proxy detected)";
    } else if (report.proxyStatus === "unknown") {
      proxyText = state.lang === "zh" ? "未知（实现未确定或读取失败）" : "Unknown (unresolved or read failed)";
    } else {
      proxyText = state.lang === "zh" ? "未检出标准代理槽" : "No EIP-1967/1167 proxy detected";
    }

    facts.push([state.lang === "zh" ? "BscScan 源码" : "BscScan Source", verifiedText]);
    facts.push([
      state.lang === "zh" ? "字节码体积" : "Bytecode Size",
      `${report.bytecode?.byteLength || 0} B`,
    ]);
    facts.push([state.lang === "zh" ? "代理检查" : "Proxy Check", proxyText]);
    facts.push([
      state.lang === "zh" ? "合约余额" : "Contract Balance",
      `${Number(report.balanceBnb || 0).toFixed(4)} BNB`,
    ]);

    for (const f of report.automatedFlags || []) {
      signals.push({
        sev: f.severity,
        text: state.lang === "zh" ? f.label_zh : f.label_en,
      });
    }
    if (!signals.length && report.isContract && report.checksComplete) {
      signals.push({ sev: "clean", text: t("no_flags") });
    }
  } else {
    const fetchText = report.fetchStatus === "ok"
      ? `HTTP ${report.httpStatus || 200} OK`
      : report.fetchStatus === "too_large"
        ? (state.lang === "zh" ? "超过 256 KiB 上限（已中止）" : "Exceeds 256 KiB cap (aborted)")
        : (report.fetchError || report.fetchStatus);

    facts.push([state.lang === "zh" ? "抓取状态" : "Fetch Status", fetchText]);
    facts.push([
      state.lang === "zh" ? "文档大小" : "Document Size",
      report.scan ? `${report.scan.bytes} B (${report.scan.lines} lines)` : "—",
    ]);
    facts.push([
      "SHA-256",
      report.scan ? shortAddr(report.scan.contentSha256) : "—",
    ]);
    facts.push([
      "Skill Hash",
      shortAddr(report.skillHash),
    ]);

    for (const f of report.scan?.findings || []) {
      signals.push({ sev: f.severity, text: state.lang === "zh" ? f.label_zh : f.label_en });
    }
    for (const s of report.scan?.positiveSignals || []) {
      signals.push({ sev: "info", text: state.lang === "zh" ? s.label_zh : s.label_en });
    }
    if (report.fetchStatus !== "ok") {
      signals.push({
        sev: "warn",
        text: report.fetchError || "Fetch failed; static scan skipped.",
      });
    } else if (!(report.scan?.findings?.length)) {
      signals.push({ sev: "info", text: t("no_skill_hits") });
    }
    if (comm.exists && comm.onChainUriMatchesHash === false) {
      signals.push({
        sev: "warn",
        text: state.lang === "zh"
          ? "链上首次写入的 Skill 标签与当前 URL 哈希不一致（已标注未验证）"
          : "On-chain initial Skill label does not match this URL's Keccak-256 hash",
      });
    }
  }

  factsGrid.innerHTML = facts
    .map(
      ([k, v]) => `<div class="fact-item"><dt>${escapeHtml(k)}</dt><dd title="${escapeHtml(v)}">${escapeHtml(v)}</dd></div>`,
    )
    .join("");

  signalsList.innerHTML = signals
    .map(
      (s) =>
        `<li class="signal-row sev-${escapeHtml(s.sev)}"><span class="signal-tag">${escapeHtml(s.sev)}</span><span>${escapeHtml(s.text)}</span></li>`,
    )
    .join("");

  const revBox = $("reviews-list");
  const reviews = comm.reviews || [];
  if (comm.available === false) {
    revBox.innerHTML = `<div class="empty-state">${escapeHtml(
      state.lang === "zh"
        ? "链上社区读取暂不可用，无法加载实名 .ai 评审记录（上方静态体检结果仍有效）。"
        : "On-chain community lookup unavailable (automated static inspection above remains valid).",
    )}</div>`;
  } else if (comm.available && comm.reviewsAvailable === false) {
    revBox.innerHTML = `<div class="empty-state">${escapeHtml(t("reviews_unavailable"))}</div>`;
  } else if (!reviews.length) {
    revBox.innerHTML = `<div class="empty-state">${escapeHtml(t("empty_reviews"))}</div>`;
  } else {
    revBox.innerHTML = reviews
      .map((r) => {
        const vText = state.lang === "zh" ? r.verdictMeta.zh : r.verdictMeta.en;
        const rText = state.lang === "zh" ? r.reasonMeta.zh : r.reasonMeta.en;
        const handleLabel = r.handleUndecodable ? r.handle : `${r.handle}.ai`;
        const noteHtml = r.noteUndecodable
          ? `<p class="review-note muted">${escapeHtml(t("note_undecodable"))}</p>`
          : r.note
            ? `<p class="review-note">${escapeHtml(r.note)}</p>`
            : "";
        return `
          <div class="review-row">
            <div class="review-top">
              <div>
                <span class="reviewer-handle">${escapeHtml(handleLabel)}</span>
                <span class="status-badge ${riskBadgeClass(r.verdict)}">${escapeHtml(vText)}</span>
              </div>
              <span class="review-time">${escapeHtml(formatTime(r.updatedAt))}</span>
            </div>
            <div class="review-reason">${escapeHtml(rText)}</div>
            ${noteHtml}
          </div>
        `;
      })
      .join("");
  }
}

function resetReviewFormForTargetSwitch() {
  state.selectedVerdict = null;
  document.querySelectorAll(".v-opt").forEach((b) => b.classList.remove("active"));
  const noteInput = $("note-input");
  if (noteInput) noteInput.value = "";
  const counter = $("note-bytes");
  if (counter) {
    counter.textContent = "0 / 280 B";
    counter.classList.remove("over-limit");
  }
}

async function runInspection(rawValue) {
  const value = String(rawValue || "").trim();
  if (!value) return;

  const requestedKind = state.mode;
  const targetIdentityKey = (kind, ref) => (kind === "contract" ? `contract:${ref.toLowerCase()}` : `skill:${ref}`);
  const prevTargetKey = state.verifiedTarget
    ? targetIdentityKey(state.verifiedTarget.kind, state.verifiedTarget.targetRef)
    : null;
  let normalizedNextRef = value;
  if (requestedKind === "skill") {
    try {
      normalizedNextRef = precheckSkillUrlClient(value);
    } catch {}
  }
  const nextTargetKey = targetIdentityKey(requestedKind, normalizedNextRef);
  const seq = ++state.inspectSeq;
  state.currentReport = null;
  state.verifiedTarget = null;
  if (prevTargetKey !== nextTargetKey) {
    resetReviewFormForTargetSwitch();
  }
  invalidatePendingTx();
  clearDossier(t("dossier_loading"));
  $("inspect-submit").disabled = true;
  $("dossier-error").classList.add("hidden");

  try {
    let requestedTarget;
    let localSkillHash = null;
    let resp;

    if (requestedKind === "contract") {
      requestedTarget = precheckContractAddressClient(value);
      resp = await fetch(`/api/inspect/contract/${encodeURIComponent(requestedTarget)}`);
    } else {
      requestedTarget = precheckSkillUrlClient(value);
      localSkillHash = keccak256Utf8(requestedTarget);
      resp = await fetch("/api/inspect/skill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: requestedTarget }),
      });
    }

    const data = await resp.json();
    if (seq !== state.inspectSeq || $("inspect-input").value.trim() !== value) return;
    if (!resp.ok) throw new Error(data.error || "Inspection failed");

    // Verify response target matches user-requested target & local Keccak-256
    if (data.kind !== requestedKind) {
      throw new Error("Inspection response kind mismatch");
    }
    if (requestedKind === "contract") {
      if (!data.address || data.address.toLowerCase() !== requestedTarget.toLowerCase()) {
        throw new Error("Inspection response address does not match requested target");
      }
      state.verifiedTarget = Object.freeze({
        kind: "contract",
        targetRef: data.address,
        skillHash: null,
      });
    } else {
      if (data.url !== requestedTarget) {
        throw new Error("Inspection response Skill URL does not match requested URL");
      }
      if (String(data.skillHash || "").toLowerCase() !== localSkillHash.toLowerCase()) {
        throw new Error("Inspection response skillHash does not match local Keccak-256(URL)");
      }
      state.verifiedTarget = Object.freeze({
        kind: "skill",
        targetRef: requestedTarget,
        skillHash: localSkillHash,
      });
    }

    state.currentReport = data;
    renderDossier(data);
    await refreshCalldata();
  } catch (err) {
    if (seq !== state.inspectSeq) return;
    state.currentReport = null;
    state.verifiedTarget = null;
    clearDossier(requestedKind === "skill" ? (state.lang === "zh" ? "链接校验未通过" : "Skill URL Rejected") : value);
    $("dossier-error").textContent = String(err.message || err);
    $("dossier-error").classList.remove("hidden");
    invalidatePendingTx(
      state.lang === "zh"
        ? `# 目标体检失败，已禁用评审提交：${err.message || err}`
        : `# Inspection failed; submission disabled: ${err.message || err}`,
    );
  } finally {
    if (seq === state.inspectSeq) {
      $("inspect-submit").disabled = false;
    }
  }
}

async function refreshCalldata() {
  const report = state.currentReport;
  const vTarget = state.verifiedTarget;
  const version = ++state.formVersion;
  const encSeq = ++state.encodeSeq;
  state.encodedSnapshot = null;
  $("btn-wallet-submit").disabled = true;
  setAllCopyButtonsEnabled(false);
  $("cmd-execute").textContent = "—";

  if (!report || !vTarget) {
    renderTxSummary(null, null);
    return;
  }

  if (report.kind === "contract" && !report.isContract) {
    const msg = state.lang === "zh"
      ? "# 该地址无合约代码（普通 EOA），合约层禁止对其提交评审"
      : "# Target has no deployed code (EOA); contract rejects reviews.";
    $("cmd-preview").textContent = msg;
    $("cmd-agent").textContent = "—";
    renderTxSummary(null, msg.replace(/^#\s*/, ""));
    return;
  }

  const verdict = state.selectedVerdict;
  if (![1, 2, 3].includes(verdict)) {
    const msg = t("select_verdict_first");
    $("cmd-preview").textContent = msg;
    $("cmd-agent").textContent = "—";
    renderTxSummary(null, msg.replace(/^#\s*/, ""));
    return;
  }

  const reasonCode = Number($("reason-select").value || 0);
  const note = $("note-input").value.trim();
  const noteBytes = utf8ByteLength(note);
  if (noteBytes > 280) {
    const msg = state.lang === "zh"
      ? `# 备注超出 280 字节限制（当前 ${noteBytes} B），请精简后再提交`
      : `# Note exceeds 280 UTF-8 bytes (${noteBytes} B); shorten before submitting`;
    $("cmd-preview").textContent = msg;
    $("cmd-agent").textContent = "—";
    renderTxSummary(null, msg.replace(/^#\s*/, ""));
    return;
  }

  const fromRaw = $("from-addr-input").value.trim();
  if (fromRaw && !/^0x[a-fA-F0-9]{40}$/.test(fromRaw)) {
    const msg = state.lang === "zh"
      ? "# Agentic Wallet 地址格式错误（须为 0x 开头 42 位十六进制地址，或留空）"
      : "# Invalid BSC 'from' address (must be 0x + 40 hex chars, or leave blank)";
    $("cmd-preview").textContent = msg;
    $("cmd-agent").textContent = "—";
    renderTxSummary(null, msg.replace(/^#\s*/, ""));
    return;
  }

  if (vTarget.kind === "skill" && utf8ByteLength(vTarget.targetRef) > 200) {
    const msg = state.lang === "zh"
      ? "# Skill URL 超出 200 UTF-8 字节上限，合约层不接受该长度"
      : "# Skill URL exceeds 200 UTF-8 bytes contract limit";
    $("cmd-preview").textContent = msg;
    $("cmd-agent").textContent = "—";
    renderTxSummary(null, msg.replace(/^#\s*/, ""));
    return;
  }

  try {
    // Encode calldata 100% locally in the browser (no draft note or 'from' address sent to backend)
    const encoded = encodeReviewCalldataLocally({
      kind: vTarget.kind,
      targetRef: vTarget.targetRef,
      verdict,
      reasonCode,
      note,
    });

    // Independently round-trip decode & verify against pinned mainnet registry + local Keccak-256(URL)
    const verified = decodeAndVerifyReviewCalldata(
      {
        kind: vTarget.kind,
        targetRef: vTarget.targetRef,
        skillHash: vTarget.skillHash,
        verdict,
        reasonCode,
        note,
      },
      encoded,
    );

    if (encSeq !== state.encodeSeq || version !== state.formVersion) return;

    const snapshot = Object.freeze({
      formVersion: version,
      ...verified,
    });
    state.encodedSnapshot = snapshot;

    // Build ALL CLI commands strictly locally from the verified snapshot
    $("cmd-preview").textContent = buildLocalVerifiedBawPreview(snapshot, fromRaw || null);
    $("cmd-execute").textContent = FIXED_BAW_EXECUTE_TEMPLATE;

    const vLabel = state.lang === "zh"
      ? { 1: "安全", 2: "谨慎", 3: "高危避坑" }[snapshot.verdict]
      : { 1: "Safe", 2: "Caution", 3: "Danger" }[snapshot.verdict];
    const skillUrl = state.config?.skillUrl || `${window.location.origin}/SKILL.md`;
    $("cmd-agent").textContent =
      state.lang === "zh"
        ? `读取 ${skillUrl}，帮我体检 ${snapshot.targetRef} 并用我的 .ai 身份预览提交「${vLabel}」评审（理由码 ${snapshot.reasonCode}${snapshot.note ? `，备注：${snapshot.note}` : ""}），请先运行 baw wallet address --json 获取 BSC(56) 地址并本地核对 calldata，预览给我确认后再执行。`
        : `Read ${skillUrl}, inspect ${snapshot.targetRef}, and preview submitting my .ai verdict "${vLabel}" (reason ${snapshot.reasonCode}${snapshot.note ? `, note: "${snapshot.note}"` : ""}). Read my BSC (56) address via baw wallet address --json, verify calldata locally, and show me the preview before executing.`;

    renderTxSummary(snapshot);
    setAllCopyButtonsEnabled(true);
    $("btn-wallet-submit").disabled = !snapshot.to || state.submittingWalletTx;
  } catch (err) {
    if (encSeq !== state.encodeSeq || version !== state.formVersion) return;
    state.encodedSnapshot = null;
    $("btn-wallet-submit").disabled = true;
    setAllCopyButtonsEnabled(false);
    $("cmd-execute").textContent = "—";
    $("cmd-preview").textContent = `# ${err.message}`;
    $("cmd-agent").textContent = "—";
    renderTxSummary(null, String(err.message || err));
  }
}

function setMode(mode) {
  const changed = mode !== state.mode;
  state.mode = mode;
  $("mode-contract").classList.toggle("active", mode === "contract");
  $("mode-contract").setAttribute("aria-selected", String(mode === "contract"));
  $("mode-skill").classList.toggle("active", mode === "skill");
  $("mode-skill").setAttribute("aria-selected", String(mode === "skill"));
  $("inspect-input").placeholder =
    mode === "contract"
      ? "0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F"
      : "https://trustlens.thecode.blog/SKILL.md";
  if (changed) {
    state.inspectSeq++;
    state.currentReport = null;
    state.verifiedTarget = null;
    resetReviewFormForTargetSwitch();
    $("inspect-submit").disabled = false;
    $("dossier-error").classList.add("hidden");
    invalidatePendingTx(
      state.lang === "zh"
        ? "# 已切换体检类型，请先执行新目标体检后再提交"
        : "# Switched mode; inspect a target before submitting",
    );
    clearDossier(state.lang === "zh" ? "请输入待体检目标" : "Enter a target to inspect");
  }
  renderQuickPicks();
}

function wireWalletProviderEvents() {
  if (state.walletEventsWired || !window.ethereum || typeof window.ethereum.on !== "function") return;
  state.walletEventsWired = true;
  window.ethereum.on("chainChanged", (newChainId) => {
    if (String(newChainId || "").toLowerCase() !== "0x38") {
      state.formVersion++;
      state.encodedSnapshot = null;
      $("btn-wallet-submit").disabled = true;
      setAllCopyButtonsEnabled(false);
      $("wallet-status").textContent = state.lang === "zh"
        ? "检测到钱包离开 BSC 主网，已中断待签名流程，请切回 BSC（56）后重新核对。"
        : "Wallet left BSC Mainnet; pending sign flow invalidated. Switch back to BSC (56) and retry.";
      $("wallet-status").className = "wallet-status err";
      $("wallet-status").classList.remove("hidden");
    }
  });
}

async function submitViaBrowserWallet() {
  const statusEl = $("wallet-status");
  const showStatus = (msg, type = "") => {
    statusEl.className = `wallet-status ${type}`;
    statusEl.innerHTML = msg;
    statusEl.classList.remove("hidden");
  };

  if (state.submittingWalletTx) {
    return;
  }

  const snapshot = state.encodedSnapshot;
  if (!snapshot || snapshot.formVersion !== state.formVersion || !snapshot.calldata || !snapshot.to) {
    showStatus(
      state.lang === "zh"
        ? "当前评审交易尚未通过本地解码校验或未选择结论，请核对表单后再提交。"
        : "Transaction calldata is not verified or verdict not selected. Check the form before submitting.",
      "err",
    );
    return;
  }

  if (!window.ethereum) {
    showStatus(
      state.lang === "zh"
        ? "未检测到浏览器 EVM 钱包插件。若使用 Binance Agentic Wallet，请切换到左侧「Agentic Wallet (CLI / Agent)」标签页。"
        : "No browser EVM wallet detected. For Binance Agentic Wallet, use the Agentic Wallet (CLI / Agent) tab.",
      "err",
    );
    return;
  }

  state.submittingWalletTx = true;
  $("btn-wallet-submit").disabled = true;

  wireWalletProviderEvents();

  const assertStillCurrent = () => {
    if (state.encodedSnapshot !== snapshot || state.formVersion !== snapshot.formVersion) {
      throw new Error(
        state.lang === "zh"
          ? "目标、模式、网络或表单内容在钱包连接期间已变更，已取消本次签名，请重新核对后再提交。"
          : "Target, mode, chain, or form changed while connecting wallet. Signing cancelled; please review and retry.",
      );
    }
  };

  try {
    showStatus(state.lang === "zh" ? "正在连接钱包并切换至 BSC 主网…" : "Connecting wallet and switching to BSC…");
    const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
    assertStillCurrent();
    const account = accounts[0];

    let chainId = await window.ethereum.request({ method: "eth_chainId" });
    assertStillCurrent();
    if (chainId.toLowerCase() !== "0x38") {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x38" }],
      });
      chainId = await window.ethereum.request({ method: "eth_chainId" });
      if (chainId.toLowerCase() !== "0x38") {
        throw new Error(state.lang === "zh" ? "钱包未切换到 BSC 主网（0x38）" : "Wallet is not on BSC Mainnet (0x38)");
      }
      assertStillCurrent();
    }

    const balData = "0x70a08231" + account.slice(2).toLowerCase().padStart(64, "0");
    const balHex = await window.ethereum.request({
      method: "eth_call",
      params: [{ to: state.config.agentIdContract, data: balData }, "latest"],
    });
    assertStillCurrent();
    if (BigInt(balHex || "0x0") === 0n) {
      showStatus(
        state.lang === "zh"
          ? `当前钱包 ${escapeHtml(shortAddr(account))} 未持有币安 Agent ID（.ai），请先在币安 App 钱包首页免费领取后再评审。`
          : `Wallet ${escapeHtml(shortAddr(account))} does not hold a Binance Agent ID (.ai). Claim your .ai ID first.`,
        "err",
      );
      return;
    }

    const finalChain = await window.ethereum.request({ method: "eth_chainId" });
    if (finalChain.toLowerCase() !== "0x38") {
      throw new Error(state.lang === "zh" ? "提交前检测到网络已离开 BSC 主网，已中止交易" : "Network left BSC Mainnet before send; aborted");
    }
    assertStillCurrent();

    showStatus(
      state.lang === "zh"
        ? `请在钱包中核对并确认：目标 ${escapeHtml(snapshot.targetRef)}，合约 ${escapeHtml(shortAddr(snapshot.to))}，转账 0 BNB…`
        : `Confirm in your wallet: target ${escapeHtml(snapshot.targetRef)}, registry ${escapeHtml(shortAddr(snapshot.to))}, value 0 BNB…`,
    );
    const txHash = await window.ethereum.request({
      method: "eth_sendTransaction",
      params: [
        {
          from: account,
          to: snapshot.to,
          value: "0x0",
          data: snapshot.calldata,
        },
      ],
    });

    const txLinkHtml = `<a href="https://bscscan.com/tx/${escapeHtml(txHash)}" target="_blank" rel="noopener noreferrer">${escapeHtml(shortAddr(txHash))} ↗</a>`;
    showStatus(
      state.lang === "zh"
        ? `已广播至 BSC 主网：${txLinkHtml}（等待链上打包确认…）`
        : `Broadcasted to BSC: ${txLinkHtml} (waiting for on-chain receipt…)`,
      "",
    );

    const receiptSeq = state.inspectSeq;
    let receipt = null;
    for (let attempt = 0; attempt < 20; attempt++) {
      await new Promise((r) => setTimeout(r, 2500));
      try {
        receipt = await window.ethereum.request({
          method: "eth_getTransactionReceipt",
          params: [txHash],
        });
      } catch {
        receipt = null;
      }
      if (receipt) break;
    }

    if (!receipt) {
      showStatus(
        state.lang === "zh"
          ? `交易已广播：${txLinkHtml}（暂未查到回执，请在 BscScan 查看确认状态）`
          : `Transaction broadcasted: ${txLinkHtml} (receipt pending; check status on BscScan)`,
        "",
      );
      return;
    }

    if (String(receipt.status || "").toLowerCase() !== "0x1") {
      showStatus(
        state.lang === "zh"
          ? `交易在链上已回滚（未生效）：${txLinkHtml}，请检查是否持有有效 .ai 或参数限制`
          : `Transaction reverted on-chain: ${txLinkHtml}. Verify active .ai ownership and parameters.`,
        "err",
      );
      return;
    }

    const blockNum = receipt.blockNumber ? parseInt(receipt.blockNumber, 16) : null;
    showStatus(
      state.lang === "zh"
        ? `链上已确认${blockNum ? `（区块 #${blockNum}）` : ""}：${txLinkHtml}（数据缓存将在约 45 秒内刷新）`
        : `Confirmed on BSC${blockNum ? ` (block #${blockNum})` : ""}: ${txLinkHtml} (cached counts refresh within ~45s)`,
      "ok",
    );

    // Refresh stats/directory after cache window clears; only re-inspect if user is still on same target
    setTimeout(async () => {
      await loadGlobalData();
      if (state.inspectSeq === receiptSeq && state.verifiedTarget?.targetRef === snapshot.targetRef) {
        await runInspection(snapshot.targetRef);
      }
    }, 46_000);
  } catch (err) {
    showStatus(escapeHtml(err?.message || String(err)), "err");
  } finally {
    state.submittingWalletTx = false;
    if (
      state.encodedSnapshot &&
      state.encodedSnapshot.formVersion === state.formVersion
    ) {
      $("btn-wallet-submit").disabled = false;
    }
  }
}

async function loadGlobalData() {
  const [cfgRes, statsRes, dirRes] = await Promise.all([
    fetch("/api/config").catch(() => null),
    fetch("/api/stats").catch(() => null),
    fetch("/api/directory").catch(() => null),
  ]);

  if (cfgRes && cfgRes.ok) {
    state.config = await cfgRes.json();
    if (state.config.bscscanContractUrl) {
      $("nav-bscscan").href = state.config.bscscanContractUrl;
      $("footer-contract").innerHTML =
        `Contract: <a href="${escapeHtml(state.config.bscscanContractUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(shortAddr(state.config.registryContract))}</a>`;
    }
  }

  if (statsRes && statsRes.ok) {
    state.stats = await statsRes.json();
  } else {
    state.stats = null;
  }

  if (dirRes && dirRes.ok) {
    state.directory = await dirRes.json();
  }

  renderStats();
  renderReasons();
  renderQuickPicks();
  renderDirectory();
}

function wireEvents() {
  $("lang-toggle").addEventListener("click", () => {
    state.lang = state.lang === "zh" ? "en" : "zh";
    localStorage.setItem("trustlens_lang", state.lang);
    applyTranslations();
  });

  $("mode-contract").addEventListener("click", () => setMode("contract"));
  $("mode-skill").addEventListener("click", () => setMode("skill"));

  // Editing target input ALWAYS cancels any in-flight inspection and invalidates pending signing state
  $("inspect-input").addEventListener("input", () => {
    state.inspectSeq++;
    state.currentReport = null;
    state.verifiedTarget = null;
    $("inspect-submit").disabled = false;
    resetReviewFormForTargetSwitch();
    invalidatePendingTx(
      state.lang === "zh"
        ? "# 输入框目标已修改，请先点击「立即体检」确认新目标后再提交"
        : "# Target input edited; click Inspect to verify the new target before submitting",
    );
  });

  $("inspect-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const val = $("inspect-input").value.trim();
    if (/^https:\/\//i.test(val) && state.mode !== "skill") setMode("skill");
    else if (/^0x[a-fA-F0-9]{40}$/.test(val) && state.mode !== "contract") setMode("contract");
    runInspection(val);
  });

  document.querySelectorAll(".v-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedVerdict = Number(btn.getAttribute("data-verdict"));
      document.querySelectorAll(".v-opt").forEach((b) => b.classList.toggle("active", b === btn));
      refreshCalldata();
    });
  });

  $("reason-select").addEventListener("change", refreshCalldata);
  $("from-addr-input").addEventListener("input", refreshCalldata);
  $("note-input").addEventListener("input", () => {
    const bytes = utf8ByteLength($("note-input").value);
    const counter = $("note-bytes");
    counter.textContent = `${bytes} / 280 B`;
    counter.classList.toggle("over-limit", bytes > 280);
    refreshCalldata();
  });

  $("exec-tab-baw").addEventListener("click", () => {
    $("exec-tab-baw").classList.add("active");
    $("exec-tab-wallet").classList.remove("active");
    $("panel-baw").classList.remove("hidden");
    $("panel-wallet").classList.add("hidden");
  });

  $("exec-tab-wallet").addEventListener("click", () => {
    $("exec-tab-wallet").classList.add("active");
    $("exec-tab-baw").classList.remove("active");
    $("panel-wallet").classList.remove("hidden");
    $("panel-baw").classList.add("hidden");
  });

  $("dir-tab-contracts").addEventListener("click", () => {
    state.dirTab = "contracts";
    $("dir-tab-contracts").classList.add("active");
    $("dir-tab-skills").classList.remove("active");
    renderDirectory();
  });

  $("dir-tab-skills").addEventListener("click", () => {
    state.dirTab = "skills";
    $("dir-tab-skills").classList.add("active");
    $("dir-tab-contracts").classList.remove("active");
    renderDirectory();
  });

  document.querySelectorAll(".copy-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      const targetId = btn.getAttribute("data-copy-target");
      const text = $(targetId).textContent;
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = t("btn_copied");
        setTimeout(() => {
          btn.textContent = t("btn_copy");
        }, 1400);
      } catch {}
    });
  });

  $("btn-wallet-submit").addEventListener("click", submitViaBrowserWallet);
}

async function init() {
  wireEvents();
  await loadGlobalData();
  applyTranslations();

  const initialAddr =
    new URLSearchParams(window.location.search).get("contract") ||
    state.directory.contracts?.[0]?.address ||
    "0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F";
  $("inspect-input").value = initialAddr;
  await runInspection(initialAddr);
}

init();
