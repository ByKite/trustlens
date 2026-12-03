import { useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  HelpCircle,
  Info,
  Loader2,
  MessageSquareText,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
  X,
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
  if (total === 0) return lang === "zh" ? "待评审" : "Unreviewed";
  if (total === 1) {
    if (comm.safeCount === 1) return lang === "zh" ? "1 位 .ai 投安全票" : "1 .ai Safe";
    if (comm.cautionCount === 1) return lang === "zh" ? "1 位 .ai 投谨慎票" : "1 .ai Caution";
    if (comm.dangerCount === 1) return lang === "zh" ? "1 位 .ai 投高危票" : "1 .ai Danger";
  }
  return lang === "zh" ? comm?.riskMeta?.zh || "待评审" : comm?.riskMeta?.en || "Unreviewed";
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
  return <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />;
}

function CodeBlock({ label, value, copyLabel, copiedLabel }) {
  const handleCopy = async () => {
    if (!value || value === "—") return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success(copiedLabel);
    } catch {
      toast.error("Copy failed");
    }
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-500">{label}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="btn-tactile inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 cursor-pointer"
        >
          <Copy className="h-3 w-3" />
          <span>{copyLabel}</span>
        </button>
      </div>
      <pre className="max-h-24 overflow-x-auto overflow-y-auto rounded-lg bg-slate-950 p-2.5 font-mono-tabular text-[11px] leading-relaxed text-slate-100 whitespace-pre-wrap break-all">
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
  hasInjectedWallet,
  encodedSnapshot,
  txStatusError,
  previewCmd,
  agentPromptCmd,
  walletStatus,
  submittingWalletTx,
  onSubmitBrowserWallet,
}) {
  const reduceMotion = useReducedMotion();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [cliOpen, setCliOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  if (!report && !isInspecting && !inspectError) return null;

  const comm = report?.community || {};
  const commAvailable = comm.available !== false;
  const totalVotes = comm.reviewCount || 0;
  const safePct = totalVotes ? ((comm.safeCount || 0) / totalVotes) * 100 : 0;
  const cautionPct = totalVotes ? ((comm.cautionCount || 0) / totalVotes) * 100 : 0;
  const dangerPct = totalVotes ? ((comm.dangerCount || 0) / totalVotes) * 100 : 0;

  let title = t("dossier_loading");
  let subtitleRef = "";
  let externalHref = "";
  let externalLabel = "";
  let autoLevel = "incomplete";
  const facts = [];
  const signals = [];

  if (report) {
    if (report.kind === "contract") {
      const match = (directory?.contracts || []).find(
        (c) => c.address.toLowerCase() === report.address.toLowerCase(),
      );
      title =
        match?.name ||
        report.sourceVerification?.contractName ||
        (report.isContract ? (lang === "zh" ? "BSC 智能合约" : "BSC Contract") : "EOA");
      subtitleRef = report.address;
      externalHref = `https://bscscan.com/address/${report.address}`;
      externalLabel = "BscScan";
      autoLevel = report.automatedLevel || "incomplete";

      const verifiedText =
        report.sourceVerification?.status === "verified"
          ? lang === "zh" ? "已开源验证" : "Verified"
          : report.sourceVerification?.status === "unverified"
            ? lang === "zh" ? "未开源" : "Unverified"
            : lang === "zh" ? "暂不可用" : "Unavailable";

      const proxyText =
        report.proxy?.status === "unavailable"
          ? lang === "zh" ? "暂不可用" : "Unavailable"
          : report.proxy?.isProxy
            ? report.proxy.proxyType
            : lang === "zh" ? "非代理合约" : "Not a proxy";

      facts.push([lang === "zh" ? "源码" : "Source", verifiedText]);
      facts.push([lang === "zh" ? "代理" : "Proxy", proxyText]);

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
          ? "HTTP 200"
          : report.fetchStatus === "too_large"
            ? lang === "zh" ? "超 256 KiB" : ">256 KiB"
            : report.fetchError || report.fetchStatus;

      facts.push([lang === "zh" ? "抓取" : "Fetch", fetchText]);
      if (report.scan?.contentSha256) {
        facts.push(["SHA-256", shortAddr(report.scan.contentSha256)]);
      }

      for (const f of report.scan?.findings || []) {
        signals.push({ sev: f.severity, text: lang === "zh" ? f.label_zh : f.label_en });
      }
      for (const s of report.scan?.positiveSignals || []) {
        signals.push({ sev: "info", text: lang === "zh" ? s.label_zh : s.label_en });
      }
      if (report.fetchStatus !== "ok") {
        signals.push({ sev: "warn", text: report.fetchError || "Fetch failed; static scan skipped." });
      } else if (!(report.scan?.findings?.length)) {
        signals.push({ sev: "clean", text: t("no_skill_hits") });
      }
      if (comm.exists && comm.onChainUriMatchesHash === false) {
        signals.push({
          sev: "warn",
          text:
            lang === "zh"
              ? "链上首次记录的 Skill 标签与当前 URL 哈希不一致"
              : "On-chain Skill label does not match this URL's Keccak-256 hash",
        });
      }
    }
  }

  const noteBytes = utf8ByteLength(note);
  const rebateActive =
    stats &&
    stats.deployed &&
    Number(stats.rebatesPaidCount || 0) < 30 &&
    Number(stats.rebatePoolBalanceBnb) >= Number(stats.rebatePerSentinelBnb);

  const copyText = async (val) => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      toast.success(t("btn_copied"));
    } catch {}
  };

  const handleCopyAgentPrompt = async () => {
    if (!agentPromptCmd || agentPromptCmd === "—") return;
    try {
      await navigator.clipboard.writeText(agentPromptCmd);
      setCopiedPrompt(true);
      toast.success(t("toast_agent_copied"));
      setTimeout(() => setCopiedPrompt(false), 2200);
    } catch {
      toast.error("Copy failed");
    }
  };

  return (
    <motion.section
      id="bench"
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
      className="scroll-mt-16 mx-auto max-w-5xl px-4 pt-8 sm:px-6"
    >
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* LEFT (8 cols): Single Unified Inspection Report Card */}
        <div className="divide-y divide-slate-200/80 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs lg:col-span-8">
          {/* 1. Target Identity */}
          <div className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {isInspecting && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
                  <h2 className="truncate text-lg font-semibold tracking-tight text-slate-950">
                    {inspectError ? (lang === "zh" ? "体检未通过" : "Inspection Rejected") : title}
                  </h2>
                </div>

                {subtitleRef && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-xs">
                    <button
                      type="button"
                      onClick={() => copyText(subtitleRef)}
                      title={subtitleRef}
                      className="btn-tactile inline-flex max-w-full items-center gap-1.5 rounded-md bg-slate-100/90 px-2 py-0.5 font-mono-tabular text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                    >
                      <span className="truncate max-w-[230px] sm:max-w-[360px]">{subtitleRef}</span>
                      <Copy className="h-3 w-3 shrink-0 text-slate-400" />
                    </button>
                    {externalHref && (
                      <a
                        href={externalHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-slate-950"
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
                >
                  {commAvailable
                    ? formatCommunityBadgeText(comm, lang)
                    : lang === "zh"
                      ? "链上暂不可用"
                      : "Unavailable"}
                </Badge>
              )}
            </div>

            {inspectError && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{inspectError}</span>
              </div>
            )}
          </div>

          {/* 2. Automated Static Checks */}
          {report && (
            <div className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h3 className="text-xs font-semibold text-slate-500">{t("section_auto")}</h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    {facts.map(([label, val]) => (
                      <span key={label} className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-0.5 ring-1 ring-slate-200/80">
                        <span className="text-slate-400">{label}</span>
                        <span className="font-mono-tabular font-medium text-slate-800">{val}</span>
                      </span>
                    ))}
                  </div>
                </div>
                <Badge variant={autoLevelToVariant(autoLevel)} dot>
                  {t(`auto_${autoLevel}`)}
                </Badge>
              </div>

              {signals.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {signals.map((s, idx) => (
                    <li
                      key={`${s.sev}-${idx}`}
                      className={cn(
                        "flex items-start gap-2 rounded-xl border px-3 py-2 text-[13px] leading-relaxed",
                        s.sev === "clean" && "border-emerald-200/70 bg-emerald-50/50 text-emerald-950",
                        s.sev === "danger" && "border-rose-200/80 bg-rose-50/70 text-rose-950",
                        (s.sev === "warn" || s.sev === "caution") &&
                          "border-amber-200/80 bg-amber-50/60 text-amber-950",
                        s.sev === "info" && "border-slate-200/80 bg-slate-50/70 text-slate-700",
                      )}
                    >
                      <SignalIcon sev={s.sev} />
                      <span>{s.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* 3. Verified .ai Community Verdicts */}
          {report && (
            <div className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-500">{t("section_reviews")}</h3>
                {commAvailable && totalVotes > 0 && (
                  <div className="flex items-center gap-2.5 font-mono-tabular text-xs">
                    <span className={comm.safeCount > 0 ? "font-semibold text-emerald-700" : "text-slate-400"}>
                      {comm.safeCount || 0} {t("verdict_safe")}
                    </span>
                    <span className="text-slate-200">·</span>
                    <span className={comm.cautionCount > 0 ? "font-semibold text-amber-700" : "text-slate-400"}>
                      {comm.cautionCount || 0} {t("verdict_caution")}
                    </span>
                    <span className="text-slate-200">·</span>
                    <span className={comm.dangerCount > 0 ? "font-semibold text-rose-700" : "text-slate-400"}>
                      {comm.dangerCount || 0} {t("verdict_danger")}
                    </span>
                  </div>
                )}
              </div>

              {commAvailable && totalVotes > 0 && (
                <div className="mt-2.5 flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  {safePct > 0 && <div className="h-full bg-emerald-500" style={{ width: `${safePct}%` }} />}
                  {cautionPct > 0 && <div className="h-full bg-amber-400" style={{ width: `${cautionPct}%` }} />}
                  {dangerPct > 0 && <div className="h-full bg-rose-500" style={{ width: `${dangerPct}%` }} />}
                </div>
              )}

              {report.kind === "skill" && (
                <p className="mt-2.5 text-xs text-slate-400">{t("skill_url_bound_note")}</p>
              )}

              <div className="mt-3.5">
                {comm.available === false ? (
                  <p className="text-xs text-slate-500">
                    {lang === "zh" ? "链上社区暂不可用。" : "On-chain community lookup unavailable."}
                  </p>
                ) : comm.reviewsAvailable === false ? (
                  <p className="text-xs text-slate-500">{t("reviews_unavailable")}</p>
                ) : !(comm.reviews || []).length ? (
                  <p className="text-xs text-slate-400">{t("empty_reviews")}</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {comm.reviews.map((r, i) => {
                      const vText = lang === "zh" ? r.verdictMeta.zh : r.verdictMeta.en;
                      const rText = lang === "zh" ? r.reasonMeta.zh : r.reasonMeta.en;
                      return (
                        <div key={`review-${r.updatedAt}-${i}`} className="py-3 first:pt-0 last:pb-0">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-slate-900">
                                {t("anon_reviewer")}
                              </span>
                              <Badge variant={riskLevelToVariant(r.verdict)}>{vText}</Badge>
                            </div>
                            <span className="font-mono-tabular text-[11px] text-slate-400">
                              {formatTime(r.updatedAt, lang)}
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-slate-500">{rText}</div>
                          {r.noteUndecodable ? (
                            <p className="mt-1 text-xs italic text-slate-400">{t("note_undecodable")}</p>
                          ) : r.note ? (
                            <p className="mt-1 text-[13px] leading-relaxed text-slate-700">{r.note}</p>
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

        {/* RIGHT (4 cols): Minimal Progressive-Disclosure .ai Verdict Card */}
        <aside className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:sticky lg:top-18 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold tracking-tight text-slate-950">{t("submit_title")}</h2>
            <button
              type="button"
              onClick={() => setGuideOpen((v) => !v)}
              aria-expanded={guideOpen}
              className={cn(
                "btn-tactile inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer",
                guideOpen
                  ? "border-slate-950 bg-slate-950 text-white"
                  : "border-slate-200/90 bg-slate-50/80 text-slate-950 hover:border-slate-300 hover:bg-slate-100",
              )}
            >
              {guideOpen ? (
                <X className="h-3.5 w-3.5 stroke-[2.25]" />
              ) : (
                <HelpCircle className="h-3.5 w-3.5 stroke-[2.25]" />
              )}
              <span>{guideOpen ? t("guide_close") : t("guide_toggle")}</span>
            </button>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            {rebateActive ? t("submit_intro_rebate") : t("submit_intro")}
          </p>

          {guideOpen && (
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
              className="mt-3 space-y-2 rounded-xl border border-slate-200/90 bg-slate-50/80 p-3 text-xs leading-relaxed text-slate-600"
            >
              <ol className="space-y-2">
                {[
                  {
                    title: t("guide_s1_title"),
                    body: rebateActive ? t("guide_s1_body_rebate") : t("guide_s1_body"),
                  },
                  { title: t("guide_s2_title"), body: t("guide_s2_body") },
                  { title: t("guide_s3_title"), body: t("guide_s3_body") },
                ].map((step, idx) => (
                  <li key={step.title} className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono-tabular text-[10px] font-semibold text-white">
                      {idx + 1}
                    </span>
                    <div>
                      <div className="font-semibold text-slate-900">{step.title}</div>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-600">{step.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <p className="border-t border-slate-200/80 pt-2 text-[11px] leading-snug text-slate-500">
                {t("guide_wallet_note")}
              </p>
            </motion.div>
          )}

          {/* 3 Verdict Buttons */}
          <div className="mt-4 grid grid-cols-3 gap-2">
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
                    "btn-tactile flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold cursor-pointer",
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

          {!selectedVerdict ? (
            <p className="mt-3 text-center text-xs text-slate-400">{t("submit_pick_hint")}</p>
          ) : (
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
              className="mt-4 space-y-3 border-t border-slate-100 pt-4"
            >
              {/* Verification Status / Error */}
              {txStatusError ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {txStatusError}
                </div>
              ) : encodedSnapshot ? (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>{lang === "zh" ? "已校验 · 0 BNB · 零授权" : "Verified · 0 BNB"}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setDetailsOpen((v) => !v)}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-medium text-emerald-700 hover:text-emerald-950 cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    <span>{detailsOpen ? t("hide_details") : t("add_details")}</span>
                  </button>
                </div>
              ) : null}

              {/* Collapsible Optional Reason & Note (zero friction by default!) */}
              {detailsOpen && (
                <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600">{t("field_reason")}</label>
                    <ReasonSelect
                      value={reasonCode}
                      onChange={onReasonChange}
                      reasons={config?.reasons || []}
                      lang={lang}
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label htmlFor="note-input" className="text-xs font-medium text-slate-600">
                        {t("field_note")}
                      </label>
                      <span
                        className={cn(
                          "font-mono-tabular text-[11px]",
                          noteBytes > 280 ? "font-semibold text-rose-600" : "text-slate-400",
                        )}
                      >
                        {noteBytes}/280
                      </span>
                    </div>
                    <input
                      id="note-input"
                      type="text"
                      value={note}
                      onChange={(e) => onNoteChange(e.target.value)}
                      placeholder={t("note_placeholder")}
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                    />
                  </div>
                </div>
              )}

              {/* Submit Method Tabs (Wallet Agent first unless browser wallet auto-detected) */}
              <Tabs.Root value={execTab} onValueChange={onExecTabChange}>
                <Tabs.List className="grid grid-cols-2 rounded-lg bg-slate-100 p-0.5">
                  {(hasInjectedWallet
                    ? [
                        { id: "wallet", label: t("exec_wallet"), icon: Wallet },
                        { id: "baw", label: t("exec_baw"), icon: MessageSquareText },
                      ]
                    : [
                        { id: "baw", label: t("exec_baw"), icon: MessageSquareText },
                        { id: "wallet", label: t("exec_wallet"), icon: Wallet },
                      ]
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = execTab === tab.id;
                    return (
                      <Tabs.Trigger
                        key={tab.id}
                        value={tab.id}
                        className={cn(
                          "inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/20",
                          active
                            ? "bg-white text-slate-950 shadow-xs"
                            : "text-slate-500 hover:text-slate-900",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{tab.label}</span>
                      </Tabs.Trigger>
                    );
                  })}
                </Tabs.List>

                <Tabs.Content value="baw" className="mt-3 space-y-2.5 focus:outline-none">
                  <button
                    type="button"
                    disabled={!encodedSnapshot}
                    onClick={handleCopyAgentPrompt}
                    className="btn-tactile flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                  >
                    {copiedPrompt ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedPrompt ? t("btn_copied_agent") : t("btn_copy_wallet_agent")}</span>
                  </button>

                  <p className="text-[11px] leading-relaxed text-slate-500">{t("agent_tab_hint")}</p>

                  {encodedSnapshot && (
                    <div className="border-t border-slate-100 pt-2">
                      <button
                        type="button"
                        onClick={() => setCliOpen((v) => !v)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        <ChevronDown
                          className={cn(
                            "h-3.5 w-3.5 transition-transform duration-150",
                            cliOpen && "rotate-180",
                          )}
                        />
                        <span>{t("cmd_cli_toggle")}</span>
                      </button>

                      {cliOpen && (
                        <div className="mt-2.5 space-y-2.5">
                          <CodeBlock
                            label={t("cmd_agent_label")}
                            value={agentPromptCmd}
                            copyLabel={t("btn_copy")}
                            copiedLabel={t("btn_copied")}
                          />
                          <input
                            type="text"
                            value={fromAddr}
                            onChange={(e) => onFromAddrChange(e.target.value)}
                            placeholder={t("field_from_addr")}
                            spellCheck={false}
                            className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 font-mono-tabular text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
                          />
                          <CodeBlock
                            label={t("cmd_preview_label")}
                            value={previewCmd}
                            copyLabel={t("btn_copy")}
                            copiedLabel={t("btn_copied")}
                          />
                          <CodeBlock
                            label={t("cmd_execute_label")}
                            value={FIXED_BAW_EXECUTE_TEMPLATE}
                            copyLabel={t("btn_copy")}
                            copiedLabel={t("btn_copied")}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </Tabs.Content>

                <Tabs.Content value="wallet" className="mt-3 space-y-2.5 focus:outline-none">
                  <button
                    type="button"
                    disabled={!encodedSnapshot || submittingWalletTx}
                    onClick={onSubmitBrowserWallet}
                    className="btn-tactile flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                  >
                    {submittingWalletTx ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wallet className="h-3.5 w-3.5" />
                    )}
                    <span>{submittingWalletTx ? t("btn_wallet_submitting") : t("btn_wallet_submit")}</span>
                  </button>

                  <p className="text-[11px] leading-relaxed text-slate-400">{t("wallet_tab_hint")}</p>

                  {walletStatus && (
                    <div
                      className={cn(
                        "rounded-lg border px-3 py-2 text-xs leading-relaxed",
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
            </motion.div>
          )}
        </aside>
      </div>
    </motion.section>
  );
}
