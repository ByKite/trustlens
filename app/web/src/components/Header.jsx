import { Globe } from "lucide-react";

export function Header({ lang, onToggleLang, onOpenAbout, t }) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
        <a href="#top" className="flex items-center gap-2.5 focus:outline-none">
          <img
            src="/brand-mark.png"
            alt="TrustLens"
            width={28}
            height={28}
            className="h-7 w-7 rounded-lg object-contain"
          />
          <span className="text-[16px] font-semibold tracking-tight text-slate-950">TrustLens</span>
        </a>

        <nav className="flex items-center gap-1 sm:gap-2">
          <a
            href="#ledger"
            className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950"
          >
            {t("nav_ledger")}
          </a>
          <a
            href="/SKILL.md"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950"
          >
            {t("nav_skill")}
          </a>
          <button
            type="button"
            onClick={onOpenAbout}
            className="btn-tactile rounded-lg px-2.5 py-1.5 text-sm font-semibold text-slate-950 hover:bg-slate-100 cursor-pointer"
          >
            {t("nav_about")}
          </button>
          <button
            type="button"
            onClick={onToggleLang}
            className="btn-tactile ml-0.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950 cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 text-slate-400" />
            <span>{lang === "zh" ? "EN" : "中文"}</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
