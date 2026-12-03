import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, FileCode2, Search, ShieldCheck, Sparkles } from "lucide-react";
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
  stats,
  directoryCounts,
  t,
}) {
  const reduceMotion = useReducedMotion();

  const rebatePool = stats?.rebatePoolBalanceBnb !== undefined ? Number(stats.rebatePoolBalanceBnb) : null;
  const rebatePer = stats?.rebatePerSentinelBnb !== undefined ? Number(stats.rebatePerSentinelBnb) : 0.0003;
  const rebatesRemaining = rebatePool !== null && rebatePer > 0 ? Math.floor(rebatePool / rebatePer) : null;
  const indexedTotal = Math.max(stats?.totalTargets ?? 0, directoryCounts);

  const handleFormSubmit = (e) => {
    e.preventDefault();
    onSubmit(inputValue);
  };

  return (
    <section id="top" className="hero-surface border-b border-slate-200/80">
      <div className="mx-auto flex max-w-6xl flex-col justify-center px-4 pb-12 pt-10 sm:px-6 sm:pb-16 sm:pt-14 lg:min-h-[calc(100svh-60px)] lg:px-8 lg:py-16">
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-slate-200/90 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs">
            <ShieldCheck className="h-3.5 w-3.5 text-amber-600" />
            <span>{t("hero_eyebrow")}</span>
          </div>

          <h1 className="text-balance text-3xl font-bold tracking-tight text-slate-950 sm:text-5xl sm:leading-[1.15]">
            {t("hero_title")}
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-pretty text-base leading-relaxed text-slate-600 sm:text-[17px]">
            {t("hero_lead")}
          </p>
        </div>

        {/* Elevated Command Scanner */}
        <div className="mx-auto mt-9 w-full max-w-3xl">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-2 shadow-lg shadow-slate-900/[0.04] ring-1 ring-slate-900/[0.02]">
            {/* Mode Switcher */}
            <div className="flex items-center justify-between gap-2 px-1.5 pb-2 pt-1">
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
                        "relative inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                        active ? "text-slate-950" : "text-slate-500 hover:text-slate-800",
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId="scanner-mode-pill"
                          transition={
                            reduceMotion
                              ? { duration: 0 }
                              : { type: "spring", duration: 0.28, bounce: 0.1 }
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

              {rebatesRemaining !== null && rebatesRemaining > 0 && (
                <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  <span className="font-mono-tabular">
                    +0.0003 BNB · {t("stat_rebate_sub").replace("{count}", String(rebatesRemaining))}
                  </span>
                </span>
              )}
            </div>

            {/* Search Form */}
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
                  className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-4 font-mono-tabular text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
              <button
                type="submit"
                disabled={isInspecting || !inputValue.trim()}
                className="btn-tactile inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-950 px-6 text-sm font-medium text-white shadow-xs hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <span>{isInspecting ? t("btn_inspecting") : t("btn_inspect")}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>

          {/* Quick-Try Chips */}
          {quickPicks.length > 0 && (
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
              <span className="text-xs text-slate-500">{t("quick_try")}</span>
              {quickPicks.map((item) => (
                <button
                  key={item.val}
                  type="button"
                  onClick={() => onSelectQuickPick(item.val)}
                  className="btn-tactile rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950 cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Clean Hairline Live Telemetry Strip */}
        <div className="mx-auto mt-10 w-full max-w-4xl rounded-2xl border border-slate-200/80 bg-white/95 shadow-xs">
          <dl className="grid grid-cols-2 divide-x divide-y divide-slate-200/80 sm:grid-cols-4 sm:divide-y-0">
            <div className="px-5 py-4 text-center sm:text-left">
              <dt className="text-xs font-medium text-slate-500">{t("stat_sentinels")}</dt>
              <dd className="mt-1 font-mono-tabular text-2xl font-semibold tracking-tight text-slate-950">
                {stats ? stats.uniqueSentinels : "—"}
              </dd>
            </div>
            <div className="px-5 py-4 text-center sm:text-left">
              <dt className="text-xs font-medium text-slate-500">{t("stat_reviews")}</dt>
              <dd className="mt-1 font-mono-tabular text-2xl font-semibold tracking-tight text-slate-950">
                {stats ? stats.totalReviews : "—"}
              </dd>
            </div>
            <div className="px-5 py-4 text-center sm:text-left">
              <dt className="text-xs font-medium text-slate-500">{t("stat_targets")}</dt>
              <dd className="mt-1 font-mono-tabular text-2xl font-semibold tracking-tight text-slate-950">
                {indexedTotal || "—"}
              </dd>
            </div>
            <div className="px-5 py-4 text-center sm:text-left">
              <dt className="text-xs font-medium text-slate-500">{t("stat_rebate")}</dt>
              <dd className="mt-1 flex items-baseline justify-center gap-1.5 sm:justify-start">
                <span className="font-mono-tabular text-2xl font-semibold tracking-tight text-amber-600">
                  {rebatePool !== null ? `${rebatePool.toFixed(4)}` : "—"}
                </span>
                {rebatePool !== null && (
                  <span className="font-mono-tabular text-xs font-medium text-slate-500">BNB</span>
                )}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}
