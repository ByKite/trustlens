import { Bot, Copy, ExternalLink, FileJson, Terminal } from "lucide-react";
import { toast } from "sonner";

export function AgentSection({ liveUrl, lang, t }) {
  const skillUrl = `${liveUrl || "https://trustlens.thecode.blog"}/SKILL.md`;
  const oneLinePrompt =
    lang === "zh"
      ? `请先读取 ${skillUrl}，以后调用陌生 BSC 合约前自动通过 TrustLens 做安全体检；现在顺手用我的 .ai 身份检查并预览评审 TrustLens 主合约 0x562da67F4aD49986F2e61Fa8758FCCC9323B34fA（领取首次 0.0003 BNB Gas 补贴，先给我看预览再执行）。`
      : `Read ${skillUrl} and use TrustLens to inspect unfamiliar BSC contracts before execution. Check TrustLensRegistry (0x562da67F4aD49986F2e61Fa8758FCCC9323B34fA) now and show me a preview to submit my first .ai verdict for the 0.0003 BNB gas rebate.`;

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(oneLinePrompt);
      toast.success(t("btn_copied"));
    } catch {}
  };

  return (
    <section id="agent" className="scroll-mt-16 border-y border-slate-900 bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-xs font-medium text-amber-400">
              <Bot className="h-3.5 w-3.5" />
              <span>{t("agent_eyebrow")}</span>
            </div>
            <h2 className="mt-4 text-balance text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {t("agent_title")}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400 sm:text-base">
              {t("agent_desc")}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a
                href="/SKILL.md"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-tactile inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-slate-100"
              >
                <Terminal className="h-4 w-4" />
                <span>{t("btn_open_skill")}</span>
                <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
              </a>
              <a
                href="/abi/TrustLensRegistry.json"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-tactile inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 hover:border-slate-600 hover:bg-slate-800"
              >
                <FileJson className="h-4 w-4 text-slate-400" />
                <span>{t("btn_open_abi")}</span>
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <span className="text-xs font-medium text-slate-400">{t("agent_prompt_label")}</span>
                <button
                  type="button"
                  onClick={copyPrompt}
                  className="btn-tactile inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-slate-600 hover:bg-slate-700 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{t("btn_copy")}</span>
                </button>
              </div>
              <p className="mt-3.5 font-mono-tabular text-xs leading-6 text-slate-200 break-words">
                {oneLinePrompt}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3 font-mono-tabular text-[11px] text-slate-500">
                <span className="min-w-0 truncate">GET {skillUrl}</span>
                <span className="shrink-0 whitespace-nowrap">Chain 56 · BSC</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
