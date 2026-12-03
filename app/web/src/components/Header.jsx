import { ExternalLink, Globe } from "lucide-react";

export function Header({ lang, onToggleLang, t, bscscanUrl }) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-15 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <a href="#top" className="flex items-center gap-2.5 focus:outline-none">
          <img
            src="/brand-mark.png"
            alt="TrustLens"
            width={30}
            height={30}
            className="h-7.5 w-7.5 rounded-lg object-contain"
          />
          <span className="text-[17px] font-semibold tracking-tight text-slate-950">TrustLens</span>
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono-tabular text-[11px] font-medium text-slate-600">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {t("network_pill")}
          </span>
        </a>

        <nav className="flex items-center gap-1 sm:gap-2">
          <a
            href="#ledger"
            className="hidden md:inline-flex rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950"
          >
            {t("nav_ledger")}
          </a>
          <a
            href="#agent"
            className="hidden md:inline-flex rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950"
          >
            {t("nav_agent")}
          </a>
          {bscscanUrl && (
            <a
              href={bscscanUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950"
            >
              <span>{t("nav_contract")}</span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
            </a>
          )}
          <button
            type="button"
            onClick={onToggleLang}
            className="btn-tactile ml-1 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950 cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 text-slate-400" />
            <span>{lang === "zh" ? "EN" : "中文"}</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
