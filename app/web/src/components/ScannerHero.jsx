import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, FileCode2, Search, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export function ScannerHero({
  mode,
  onModeChange,
  inputValue,
  onInputChange,
  onSubmit,
  isInspecting,
  quickPicks,
  onSelectQuickPick,
  t,
}) {
  const reduceMotion = useReducedMotion();

  const handleFormSubmit = (e) => {
    e.preventDefault();
    onSubmit(inputValue);
  };

  return (
    <section id="top" className="hero-surface border-b border-slate-200/80">
      <div className="mx-auto max-w-5xl px-4 pb-8 pt-8 sm:px-6 sm:pb-10 sm:pt-11">
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="text-balance text-2xl font-bold tracking-tight text-slate-950 sm:text-[34px] sm:leading-tight">
            {t("hero_title")}
          </h1>
          <p className="mt-2.5 text-sm text-slate-600 sm:text-[15px]">
            {t("hero_lead")}
          </p>
        </div>

        <div className="mx-auto mt-6 max-w-2xl">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-sm">
            <div className="flex items-center px-1 pb-1.5 pt-0.5">
              <div
                role="tablist"
                aria-label="Inspection target type"
                className="inline-flex rounded-lg bg-slate-100/90 p-0.5"
              >
                {[
                  { id: "contract", label: t("tab_contract"), icon: ShieldCheck },
                  { id: "skill", label: t("tab_skill"), icon: FileCode2 },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = mode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onModeChange(tab.id)}
                      className={cn(
                        "relative inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                        active ? "text-slate-950" : "text-slate-500 hover:text-slate-800",
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId="scanner-mode-pill"
                          transition={
                            reduceMotion
                              ? { duration: 0 }
                              : { type: "spring", duration: 0.25, bounce: 0.08 }
                          }
                          className="absolute inset-0 rounded-md bg-white shadow-xs ring-1 ring-slate-200/80"
                        />
                      )}
                      <Icon className="relative z-10 h-3.5 w-3.5" />
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <form onSubmit={handleFormSubmit} className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={inputValue}
                  onChange={(e) => onInputChange(e.target.value)}
                  placeholder={
                    mode === "contract"
                      ? "0x562da67F4aD49986F2e61Fa8758FCCC9323B34fA"
                      : "https://trustlens.thecode.blog/SKILL.md"
                  }
                  spellCheck={false}
                  autoComplete="off"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-3.5 font-mono-tabular text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
              <button
                type="submit"
                disabled={isInspecting || !inputValue.trim()}
                className="btn-tactile inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <span>{isInspecting ? t("btn_inspecting") : t("btn_inspect")}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>

          {quickPicks.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
              <span className="text-xs text-slate-400">{t("quick_try")}</span>
              {quickPicks.map((item) => (
                <button
                  key={item.val}
                  type="button"
                  onClick={() => onSelectQuickPick(item.val)}
                  className="btn-tactile rounded-full border border-slate-200/90 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-600 hover:border-slate-300 hover:text-slate-950 cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
