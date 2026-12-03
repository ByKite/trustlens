import { Bot, Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";

export function AgentSection({ liveUrl, lang, t }) {
  const skillUrl = `${liveUrl || "https://trustlens.thecode.blog"}/SKILL.md`;
  const oneLinePrompt =
    lang === "zh"
      ? `请先读取 ${skillUrl}，以后调用陌生 BSC 合约前自动通过 TrustLens 做安全体检；现在用我的 .ai 身份检查并预览评审 0x562da67F4aD49986F2e61Fa8758FCCC9323B34fA（先给我看预览再执行）。`
      : `Read ${skillUrl} and use TrustLens to check unfamiliar BSC contracts before execution. Inspect 0x562da67F4aD49986F2e61Fa8758FCCC9323B34fA and show me a preview before submitting my .ai verdict.`;

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(oneLinePrompt);
      toast.success(t("btn_copied"));
    } catch {}
  };

  return (
    <section id="agent" className="scroll-mt-16 mx-auto max-w-5xl px-4 pb-12 sm:px-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <Bot className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-950">{t("agent_title")}</h2>
            <p className="mt-0.5 text-xs text-slate-600">{t("agent_desc")}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={copyPrompt}
            className="btn-tactile inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>{t("btn_copy_agent")}</span>
          </button>
          <a
            href="/SKILL.md"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50"
          >
            <span>{t("btn_open_skill")}</span>
            <ExternalLink className="h-3 w-3 text-slate-400" />
          </a>
          <a
            href="/abi/TrustLensRegistry.json"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50"
          >
            <span>{t("btn_open_abi")}</span>
          </a>
        </div>
      </div>
    </section>
  );
}
