import * as Tabs from "@radix-ui/react-tabs";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Info,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Badge, autoLevelToVariant, riskLevelToVariant } from "@/components/ui/Badge";
import { ReasonSelect } from "@/components/ui/ReasonSelect";
import {
  FIXED_BAW_EXECUTE_TEMPLATE,
  shortAddr,
  utf8ByteLength,
} from "@/lib/calldata";
import { cn } from "@/lib/utils";

function formatCommunityBadgeText(comm, lang) {
  const total = comm?.reviewCount || 0;
  if (total === 1) {
    if (comm.safeCount === 1) return lang === "zh" ? "1 位 .ai 投安全票" : "1 .ai Safe vote";
    if (comm.cautionCount === 1) return lang === "zh" ? "1 位 .ai 投谨慎票" : "1 .ai Caution vote";
    if (comm.dangerCount === 1) return lang === "zh" ? "1 位 .ai 投高危票" : "1 .ai Danger vote";
  }
  return lang === "zh" ? comm?.riskMeta?.zh || "待社区评审" : comm?.riskMeta?.en || "Unreviewed";
}

function formatTime(unixSec, lang) {
  if (!unixSec) return "—";
  return new Date(unixSec * 1000).toLocaleString(lang === "zh" ? "zh-CN" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function SignalIcon({ sev }) {
  if (sev === "clean") return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />;
  if (sev === "danger") return <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />;
  if (sev === "warn" || sev === "caution") return <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />;
  return <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />;
}

function CodeBlock({ label, value, disabled, copyLabel, copiedLabel }) {
  const handleCopy = async () => {
    if (disabled || !value || value === "—") return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success(copiedLabel);
    } catch {
      toast.error("Copy failed");
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-600">{label}</span>
        <button
          type="button"
          disabled={disabled || !value || value === "—"}
          onClick={handleCopy}
          className="btn-tactile inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
        >
          <Copy className="h-3 w-3" />
          <span>{copyLabel}</span>
        </button>
      </div>
      <pre className="max-h-28 overflow-x-auto overflow-y-auto rounded-lg border border-slate-200/90 bg-slate-950 p-3 font-mono-tabular text-[11.5px] leading-relaxed text-slate-100 whitespace-pre-wrap break-all">
        {value || "—"}
      </pre>
    </div>
  );
}

export function DossierWorkspace({
  lang,
  t,
  config,
  stats,
  directory,
  isInspecting,
  inspectError,
  report,
  selectedVerdict,
  onSelectVerdict,
  reasonCode,
  onReasonChange,
  note,
  onNoteChange,
  fromAddr,
  onFromAddrChange,
  execTab,
  onExecTabChange,
  encodedSnapshot,
  txStatusError,
  previewCmd,
  agentPromptCmd,
  walletStatus,
  submittingWalletTx,
  onSubmitBrowserWallet,
}) {
  const reduceMotion = useReducedMotion();

  if (!isInspecting && !inspectError && !report) return null;

  const comm = report?.community || {};
  const commAvailable = comm.available !== false;
  const totalVotes = comm.reviewCount || 0;
  const safePct = totalVotes > 0 ? (comm.safeCount / totalVotes) * 100 : 0;
  const cautionPct = totalVotes > 0 ? (comm.cautionCount / totalVotes) * 100 : 0;
  const dangerPct = totalVotes > 0 ? (comm.dangerCount / totalVotes) * 100 : 0;

  let title = t("dossier_loading");
  let subtitleRef = "";
  let externalHref = null;
  let externalLabel = "";
  let autoLevel = "incomplete";
  const facts = [];
  const signals = [];

  if (report) {
    if (report.kind === "contract") {
      const match = (directory?.contracts || []).find(
        (c) => c.address.toLowerCase() === report.address.toLowerCase(),
      );
      title = report.bscscan?.contractName || match?.name || shortAddr(report.address);
      subtitleRef = report.address;
      externalHref = report.bscscanUrl;
      externalLabel = "BscScan";
      autoLevel = report.automatedLevel;

      const verifiedText = !report.isContract
        ? lang === "zh" ? "无合约代码（EOA）" : "No Bytecode (EOA)"
        : report.bytecode?.isEip7702Delegation
          ? lang === "zh" ? "EIP-7702 委托 EOA" : "EIP-7702 Delegated EOA"
          : report.bscscan?.isVerified === true
            ? lang === "zh" ? "已开源验证" : "Verified"
            : report.bscscan?.isVerified === false
              ? lang === "zh" ? "未验证源码" : "Unverified"
              : lang === "zh" ? "检查不可用" : "Unavailable";

      const proxyText =
        report.proxyStatus === "detected"
          ? lang === "zh" ? "检测到代理模式" : "Proxy detected"
          : report.proxyStatus === "unknown"
            ? lang === "zh" ? "实现未确定" : "Unresolved"
            : lang === "zh" ? "未检出标准代理" : "No EIP-1967/1167 proxy";

      facts.push([lang === "zh" ? "BscScan 源码" : "BscScan Source", verifiedText]);
      facts.push([lang === "zh" ? "字节码体积" : "Bytecode Size", `${report.bytecode?.byteLength || 0} B`]);
      facts.push([lang === "zh" ? "代理检查" : "Proxy Check", proxyText]);
      facts.push([lang === "zh" ? "合约余额" : "Contract Balance", `${Number(report.balanceBnb || 0).toFixed(4)} BNB`]);

      for (const f of report.automatedFlags || []) {
        signals.push({ sev: f.severity, text: lang === "zh" ? f.label_zh : f.label_en });
      }
      if (!signals.length && report.isContract && report.checksComplete) {
        signals.push({ sev: "clean", text: t("no_flags") });
      }
    } else {
      const match = (directory?.skills || []).find((s) => s.url === report.url);
      let hostTitle = report.url;
      try {
        hostTitle = new URL(report.url).hostname;
      } catch {}
      title = match?.name || hostTitle;
      subtitleRef = report.url;
      externalHref = report.url;
      externalLabel = "SKILL.md";
      autoLevel = report.fetchStatus === "ok" && report.scan ? report.scan.automatedLevel : "incomplete";

      const fetchText =
        report.fetchStatus === "ok"
          ? `HTTP ${report.httpStatus || 200} OK`
          : report.fetchStatus === "too_large"
            ? lang === "zh" ? "超过 256 KiB 上限" : "Exceeds 256 KiB cap"
            : report.fetchError || report.fetchStatus;

      facts.push([lang === "zh" ? "抓取状态" : "Fetch Status", fetchText]);
      facts.push([
        lang === "zh" ? "文档大小" : "Document Size",
        report.scan ? `${report.scan.bytes} B (${report.scan.lines} lines)` : "—",
      ]);
      facts.push(["SHA-256", report.scan ? shortAddr(report.scan.contentSha256) : "—"]);
      facts.push(["Skill Hash", shortAddr(report.skillHash)]);

      for (const f of report.scan?.findings || []) {
        signals.push({ sev: f.severity, text: lang === "zh" ? f.label_zh : f.label_en });
      }
      for (const s of report.scan?.positiveSignals || []) {
        signals.push({ sev: "info", text: lang === "zh" ? s.label_zh : s.label_en });
      }
      if (report.fetchStatus !== "ok") {
        signals.push({ sev: "warn", text: report.fetchError || "Fetch failed; static scan skipped." });
      } else if (!(report.scan?.findings?.length)) {
        signals.push({ sev: "info", text: t("no_skill_hits") });
      }
      if (comm.exists && comm.onChainUriMatchesHash === false) {
        signals.push({
          sev: "warn",
          text:
            lang === "zh"
              ? "链上首次写入的 Skill 标签与当前 URL 哈希不一致（已标注未验证）"
              : "On-chain initial Skill label does not match this URL's Keccak-256 hash",
        });
      }
    }
  }

  const noteBytes = utf8ByteLength(note);
  const rebateActive =
    stats &&
    stats.deployed &&
    Number(stats.rebatePoolBalanceBnb) >= Number(stats.rebatePerSentinelBnb);
  const rebateCopy = rebateActive
    ? t("submit_intro_rebate")
        .replace("{pool}", Number(stats.rebatePoolBalanceBnb).toFixed(4))
        .replace("{per}", stats.rebatePerSentinelBnb)
    : t("submit_intro");

  const copyRef = async () => {
    if (!subtitleRef) return;
    try {
      await navigator.clipboard.writeText(subtitleRef);
      toast.success(t("btn_copied"));
    } catch {}
  };

  return (
    <motion.section
      id="bench"
      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
      className="scroll-mt-16 mx-auto max-w-6xl px-4 pt-10 sm:px-6 lg:px-8"
    >
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN (7 cols): Evidence Dossier */}
        <div className="space-y-5 lg:col-span-7">
          {/* Primary Identity + Consensus Card */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
            <div className="border-b border-slate-200/80 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {isInspecting && <Loader2 className="h-4 w-4 animate-spin text-amber-600" />}
                    <h2 className="truncate text-xl font-semibold tracking-tight text-slate-950">
                      {inspectError ? (lang === "zh" ? "体检未通过" : "Inspection Rejected") : title}
                    </h2>
                  </div>

                  {subtitleRef && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={copyRef}
                        title={subtitleRef}
                        className="btn-tactile inline-flex max-w-full items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono-tabular text-slate-700 hover:border-slate-300 hover:text-slate-950 cursor-pointer"
                      >
                        <span className="truncate max-w-[260px] sm:max-w-[380px]">{subtitleRef}</span>
                        <Copy className="h-3 w-3 shrink-0 text-slate-400" />
                      </button>
                      {externalHref && (
                        <a
                          href={externalHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-950"
                        >
                          <span>{externalLabel}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>

                {report && (
                  <Badge
                    variant={commAvailable ? riskLevelToVariant(comm.riskLevel || 0) : "neutral"}
                    dot
                    className="px-3 py-1 text-xs"
                  >
                    {commAvailable
                      ? formatCommunityBadgeText(comm, lang)
                      : lang === "zh"
                        ? "链上社区暂不可用"
                        : "Community unavailable"}
                  </Badge>
                )}
              </div>

              {inspectError && (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{inspectError}</span>
                </div>
              )}
            </div>

            {/* Community Consensus Breakdown */}
            {report && (
              <div className="p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold tracking-wide text-slate-500">
                    {t("section_community")}
                  </h3>
                  <span className="font-mono-tabular text-xs font-medium text-slate-600">
                    {t("trust_rate")}:{" "}
                    <strong className="text-slate-950">
                      {commAvailable && totalVotes > 0 ? `${(comm.trustScoreBps / 100).toFixed(1)}%` : "—"}
                    </strong>
                  </span>
                </div>

                {/* Proportional Consensus Track */}
                <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  {safePct > 0 && (
                    <div
                      className="h-full bg-emerald-500 transition-[width] duration-300"
                      style={{ width: `${safePct}%` }}
                    />
                  )}
                  {cautionPct > 0 && (
                    <div
                      className="h-full bg-amber-400 transition-[width] duration-300"
                      style={{ width: `${cautionPct}%` }}
                    />
                  )}
                  {dangerPct > 0 && (
                    <div
                      className="h-full bg-rose-500 transition-[width] duration-300"
                      style={{ width: `${dangerPct}%` }}
                    />
                  )}
                </div>

                <dl className="mt-4 grid grid-cols-4 divide-x divide-slate-200/80 rounded-xl border border-slate-200/80 bg-slate-50/70">
                  <div className="px-3 py-2.5 text-center">
                    <dt className="text-[11px] font-medium text-slate-500">{t("verdict_safe")}</dt>
                    <dd
                      className={cn(
                        "mt-0.5 font-mono-tabular text-lg font-semibold",
                        commAvailable && (comm.safeCount || 0) > 0 ? "text-emerald-700" : "text-slate-300",
                      )}
                    >
                      {commAvailable ? comm.safeCount || 0 : "—"}
                    </dd>
                  </div>
                  <div className="px-3 py-2.5 text-center">
                    <dt className="text-[11px] font-medium text-slate-500">{t("verdict_caution")}</dt>
                    <dd
                      className={cn(
                        "mt-0.5 font-mono-tabular text-lg font-semibold",
                        commAvailable && (comm.cautionCount || 0) > 0 ? "text-amber-700" : "text-slate-300",
                      )}
                    >
                      {commAvailable ? comm.cautionCount || 0 : "—"}
                    </dd>
                  </div>
                  <div className="px-3 py-2.5 text-center">
                    <dt className="text-[11px] font-medium text-slate-500">{t("verdict_danger")}</dt>
                    <dd
                      className={cn(
                        "mt-0.5 font-mono-tabular text-lg font-semibold",
                        commAvailable && (comm.dangerCount || 0) > 0 ? "text-rose-700" : "text-slate-300",
                      )}
                    >
                      {commAvailable ? comm.dangerCount || 0 : "—"}
                    </dd>
                  </div>
                  <div className="px-3 py-2.5 text-center">
                    <dt className="text-[11px] font-medium text-slate-500">{t("verdict_total")}</dt>
                    <dd className="mt-0.5 font-mono-tabular text-lg font-semibold text-slate-900">
                      {commAvailable ? totalVotes : "—"}
                    </dd>
                  </div>
                </dl>

                {report.kind === "skill" && (
                  <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
                    {t("skill_url_bound_note")}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Automated Static Inspection Card */}
          {report && (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold tracking-wide text-slate-500">
                  {t("section_auto")}
                </h3>
                <Badge variant={autoLevelToVariant(autoLevel)} dot>
                  {t(`auto_${autoLevel}`)}
                </Badge>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {facts.map(([label, val]) => (
                  <div
                    key={label}
                    className="rounded-xl border border-slate-200/70 bg-slate-50/60 px-3 py-2.5"
                  >
                    <dt className="text-[11px] font-medium text-slate-500">{label}</dt>
                    <dd
                      title={val}
                      className="mt-1 truncate font-mono-tabular text-xs font-semibold text-slate-900"
                    >
                      {val}
                    </dd>
                  </div>
                ))}
              </dl>

              <ul className="mt-4 space-y-2">
                {signals.map((s, idx) => (
                  <li
                    key={`${s.sev}-${idx}`}
                    className={cn(
                      "flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed",
                      s.sev === "clean" && "border-emerald-200/80 bg-emerald-50/60 text-emerald-950",
                      s.sev === "danger" && "border-rose-200/80 bg-rose-50/70 text-rose-950",
                      (s.sev === "warn" || s.sev === "caution") &&
                        "border-amber-200/80 bg-amber-50/70 text-amber-950",
                      s.sev === "info" && "border-slate-200/80 bg-slate-50/80 text-slate-700",
                    )}
                  >
                    <SignalIcon sev={s.sev} />
                    <span>{s.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Verified .ai Verdicts Card */}
          {report && (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xs font-semibold tracking-wide text-slate-500">
                  {t("section_reviews")}
                </h3>
                <span className="text-[11px] text-slate-400">{t("privacy_note")}</span>
              </div>

              <div className="mt-4">
                {comm.available === false ? (
                  <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-center text-sm text-slate-500">
                    {lang === "zh"
                      ? "链上社区读取暂不可用（上方静态体检结果仍有效）。"
                      : "On-chain community lookup unavailable (static inspection above remains valid)."}
                  </p>
                ) : comm.reviewsAvailable === false ? (
                  <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-center text-sm text-slate-500">
                    {t("reviews_unavailable")}
                  </p>
                ) : !(comm.reviews || []).length ? (
                  <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-5 text-center text-sm text-slate-500">
                    {t("empty_reviews")}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200/80 rounded-xl border border-slate-200/80">
                    {comm.reviews.map((r, i) => {
                      const handleLabel = r.handleUndecodable ? r.handle : `${r.handle}.ai`;
                      const vText = lang === "zh" ? r.verdictMeta.zh : r.verdictMeta.en;
                      const rText = lang === "zh" ? r.reasonMeta.zh : r.reasonMeta.en;
                      return (
                        <div key={`${handleLabel}-${i}`} className="p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono-tabular text-sm font-semibold text-slate-950">
                                {handleLabel}
                              </span>
                              <Badge variant={riskLevelToVariant(r.verdict)}>{vText}</Badge>
                            </div>
                            <span className="font-mono-tabular text-xs text-slate-400">
                              {formatTime(r.updatedAt, lang)}
                            </span>
                          </div>
                          <div className="mt-1.5 text-xs font-medium text-slate-600">{rText}</div>
                          {r.noteUndecodable ? (
                            <p className="mt-1.5 text-xs italic text-slate-400">{t("note_undecodable")}</p>
                          ) : r.note ? (
                            <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{r.note}</p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN (5 cols): Sticky .ai Verdict Submission Workbench */}
        <aside className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6 lg:sticky lg:top-20 lg:col-span-5">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-base font-semibold tracking-tight text-slate-950">{t("submit_title")}</h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              <Lock className="h-3 w-3 text-slate-400" />
              {t("ownerless_tag")}
            </span>
          </div>

          <div
            className={cn(
              "mt-3 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed",
              rebateActive
                ? "border-amber-200/90 bg-amber-50/70 text-amber-950"
                : "border-slate-200/80 bg-slate-50 text-slate-600",
            )}
          >
            <div className="flex items-start gap-2">
              {rebateActive && <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />}
              <span>{rebateCopy}</span>
            </div>
          </div>

          {/* Step 1: Verdict Explicit Choice */}
          <div className="mt-5 space-y-2">
            <label className="block text-xs font-semibold text-slate-700">{t("field_verdict")}</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                {
                  val: 1,
                  label: t("verdict_safe"),
                  icon: ShieldCheck,
                  activeCls: "border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/20",
                  iconCls: "text-emerald-600",
                },
                {
                  val: 2,
                  label: t("verdict_caution"),
                  icon: AlertTriangle,
                  activeCls: "border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-500/20",
                  iconCls: "text-amber-600",
                },
                {
                  val: 3,
                  label: t("verdict_danger"),
                  icon: ShieldAlert,
                  activeCls: "border-rose-500 bg-rose-50 text-rose-900 ring-2 ring-rose-500/20",
                  iconCls: "text-rose-600",
                },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = selectedVerdict === opt.val;
                return (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => onSelectVerdict(opt.val)}
                    className={cn(
                      "btn-tactile flex flex-col items-center justify-center gap-1.5 rounded-xl border px-3 py-3 text-xs font-semibold cursor-pointer",
                      active
                        ? opt.activeCls
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
                    )}
                  >
                    <Icon className={cn("h-4 w-4", active ? opt.iconCls : "text-slate-400")} />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Reason Select (Radix UI) */}
          <div className="mt-4 space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">{t("field_reason")}</label>
            <ReasonSelect
              value={reasonCode}
              onChange={onReasonChange}
              reasons={config?.reasons || []}
              lang={lang}
            />
          </div>

          {/* Step 3: Short Note */}
          <div className="mt-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="note-input" className="text-xs font-semibold text-slate-700">
                {t("field_note")}
              </label>
              <span
                className={cn(
                  "font-mono-tabular text-[11px]",
                  noteBytes > 280 ? "font-semibold text-rose-600" : "text-slate-400",
                )}
              >
                {noteBytes} / 280 B
              </span>
            </div>
            <textarea
              id="note-input"
              rows={2}
              value={note}
              onChange={(e) => onNoteChange(e.target.value)}
              placeholder={t("note_placeholder")}
              className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          {/* Locally Verified Tx Summary */}
          {(encodedSnapshot || txStatusError) && (
            <div
              className={cn(
                "mt-4 rounded-xl border px-3.5 py-2.5 font-mono-tabular text-[11.5px] leading-relaxed",
                txStatusError
                  ? "border-amber-200 bg-amber-50/70 text-amber-900"
                  : "border-emerald-200/80 bg-emerald-50/50 text-emerald-950",
              )}
            >
              {txStatusError ? (
                <span>{txStatusError}</span>
              ) : (
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 font-sans text-xs font-semibold text-emerald-800">
                    <Check className="h-3.5 w-3.5" />
                    <span>
                      {lang === "zh"
                        ? "已本地解码校验 · 0 BNB 转账 · 零授权"
                        : "Locally decoded & verified · 0 BNB · 0 approvals"}
                    </span>
                  </div>
                  <div className="truncate text-slate-700">
                    to: {shortAddr(encodedSnapshot.to)} · target: {shortAddr(encodedSnapshot.targetRef)}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Execution Channel Tabs (Radix Tabs) */}
          <Tabs.Root value={execTab} onValueChange={onExecTabChange} className="mt-5">
            <Tabs.List className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
              {[
                { id: "baw", label: t("exec_baw"), icon: Terminal },
                { id: "wallet", label: t("exec_wallet"), icon: Wallet },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = execTab === tab.id;
                return (
                  <Tabs.Trigger
                    key={tab.id}
                    value={tab.id}
                    className={cn(
                      "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer",
                      active
                        ? "bg-white text-slate-950 shadow-xs ring-1 ring-slate-200/80"
                        : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </Tabs.Trigger>
                );
              })}
            </Tabs.List>

            <Tabs.Content value="baw" className="mt-4 space-y-3.5 focus:outline-none">
              <div className="space-y-1.5">
                <label htmlFor="from-addr-input" className="block text-xs font-medium text-slate-600">
                  {t("field_from_addr")}
                </label>
                <input
                  id="from-addr-input"
                  type="text"
                  value={fromAddr}
                  onChange={(e) => onFromAddrChange(e.target.value)}
                  placeholder="0xaE14eC3c34a848477a6C6FE55dC2237526DA616C"
                  spellCheck={false}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 font-mono-tabular text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              {encodedSnapshot ? (
                <>
                  <CodeBlock
                    label={t("cmd_preview_label")}
                    value={previewCmd}
                    disabled={false}
                    copyLabel={t("btn_copy")}
                    copiedLabel={t("btn_copied")}
                  />

                  <CodeBlock
                    label={t("cmd_execute_label")}
                    value={FIXED_BAW_EXECUTE_TEMPLATE}
                    disabled={false}
                    copyLabel={t("btn_copy")}
                    copiedLabel={t("btn_copied")}
                  />

                  <CodeBlock
                    label={t("cmd_agent_label")}
                    value={agentPromptCmd}
                    disabled={false}
                    copyLabel={t("btn_copy")}
                    copiedLabel={t("btn_copied")}
                  />
                </>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-5 text-center text-xs leading-relaxed text-slate-500">
                  {lang === "zh"
                    ? "选定上方「安全 / 谨慎 / 高危」结论后，将在浏览器本地编码并解码核对 calldata，自动展开安全的 baw 预览与执行命令。"
                    : "Choose Safe, Caution, or Danger above to locally encode, verify calldata, and reveal the baw preview & execute commands."}
                </div>
              )}
            </Tabs.Content>

            <Tabs.Content value="wallet" className="mt-4 space-y-3.5 focus:outline-none">
              <p className="text-xs leading-relaxed text-slate-600">{t("wallet_hint")}</p>

              <button
                type="button"
                disabled={!encodedSnapshot || submittingWalletTx}
                onClick={onSubmitBrowserWallet}
                className="btn-tactile flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-medium text-white shadow-xs hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                {submittingWalletTx ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Wallet className="h-4 w-4" />
                )}
                <span>{submittingWalletTx ? t("btn_wallet_submitting") : t("btn_wallet_submit")}</span>
              </button>

              {walletStatus && (
                <div
                  className={cn(
                    "rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed",
                    walletStatus.type === "err" && "border-rose-200 bg-rose-50 text-rose-900",
                    walletStatus.type === "ok" && "border-emerald-200 bg-emerald-50 text-emerald-900",
                    !walletStatus.type && "border-slate-200 bg-slate-50 text-slate-700",
                  )}
                >
                  <span>{walletStatus.message}</span>
                  {walletStatus.txHash && (
                    <a
                      href={`https://bscscan.com/tx/${walletStatus.txHash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-1.5 inline-flex items-center gap-0.5 font-mono-tabular font-semibold underline underline-offset-2"
                    >
                      {shortAddr(walletStatus.txHash)}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
            </Tabs.Content>
          </Tabs.Root>
        </aside>
      </div>
    </motion.section>
  );
}
