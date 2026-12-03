import * as Tabs from "@radix-ui/react-tabs";
import { ArrowUpRight, FileCode2, ShieldCheck } from "lucide-react";
import { Badge, riskLevelToVariant } from "@/components/ui/Badge";
import { shortAddr } from "@/lib/calldata";
import { cn } from "@/lib/utils";

function formatLedgerStatus(item, lang) {
  if (item.onChainStatus === "unavailable") {
    return lang === "zh" ? item.riskMeta.zh : item.riskMeta.en;
  }
  if (item.totalReviews === 1) {
    if (item.safeCount === 1) return lang === "zh" ? "1 位 .ai 投安全票" : "1 .ai Safe vote";
    if (item.cautionCount === 1) return lang === "zh" ? "1 位 .ai 投谨慎票" : "1 .ai Caution vote";
    if (item.dangerCount === 1) return lang === "zh" ? "1 位 .ai 投高危票" : "1 .ai Danger vote";
  }
  return lang === "zh" ? item.riskMeta?.zh || "待社区评审" : item.riskMeta?.en || "Unreviewed";
}

export function SafetyLedger({ directory, dirTab, onDirTabChange, onSelectTarget, lang, t }) {
  const rows = dirTab === "contracts" ? directory?.contracts || [] : directory?.skills || [];

  return (
    <section id="ledger" className="scroll-mt-16 mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
      <Tabs.Root value={dirTab} onValueChange={onDirTabChange}>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-950">{t("dir_title")}</h2>
            <p className="mt-1 text-sm text-slate-600">{t("dir_sub")}</p>
          </div>

          <Tabs.List className="inline-flex w-fit rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            {[
              { id: "contracts", label: t("dir_contracts"), count: directory?.contracts?.length || 0, icon: ShieldCheck },
              { id: "skills", label: t("dir_skills"), count: directory?.skills?.length || 0, icon: FileCode2 },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = dirTab === tab.id;
              return (
                <Tabs.Trigger
                  key={tab.id}
                  value={tab.id}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                    active
                      ? "bg-slate-950 text-white shadow-xs"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-950",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.2 font-mono-tabular text-[10px]",
                      active ? "bg-white/15 text-white" : "bg-slate-100 text-slate-500",
                    )}
                  >
                    {tab.count}
                  </span>
                </Tabs.Trigger>
              );
            })}
          </Tabs.List>
        </div>

        <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
          {/* Mobile stacked ledger list (< 640px) */}
          <div className="divide-y divide-slate-200/80 sm:hidden">
            {rows.map((item) => {
              const isContractRow = dirTab === "contracts";
              const clickable = isContractRow || Boolean(item.verifiedUrl && item.url);
              const targetVal = isContractRow ? item.address : item.url || "";
              const sub = isContractRow
                ? shortAddr(item.address)
                : item.verifiedUrl && item.url
                  ? item.url.replace(/^https:\/\//, "")
                  : item.displaySub || shortAddr(item.skillHash);

              return (
                <div
                  key={targetVal || item.skillHash || item.name}
                  onClick={clickable ? () => onSelectTarget(isContractRow ? "contract" : "skill", targetVal) : undefined}
                  className={cn("p-4", clickable && "cursor-pointer active:bg-slate-50")}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-950">{item.name}</div>
                      <div className="mt-0.5 truncate font-mono-tabular text-xs text-slate-500">{sub}</div>
                    </div>
                    <span className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      {item.category}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Badge variant={riskLevelToVariant(item.riskLevel)} dot>
                        {formatLedgerStatus(item, lang)}
                      </Badge>
                      <span className="font-mono-tabular text-xs">
                        {item.onChainStatus === "unavailable" ? (
                          <span className="text-slate-400">— / — / —</span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <span className={item.safeCount > 0 ? "font-semibold text-emerald-700" : "text-slate-300"}>
                              {item.safeCount}
                            </span>
                            <span className="text-slate-200">/</span>
                            <span className={item.cautionCount > 0 ? "font-semibold text-amber-700" : "text-slate-300"}>
                              {item.cautionCount}
                            </span>
                            <span className="text-slate-200">/</span>
                            <span className={item.dangerCount > 0 ? "font-semibold text-rose-700" : "text-slate-300"}>
                              {item.dangerCount}
                            </span>
                          </span>
                        )}
                      </span>
                    </div>
                    {clickable && <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400" />}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop ledger table (>= 640px) */}
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3.5">{t("col_target")}</th>
                  <th className="px-4 py-3.5">{t("col_category")}</th>
                  <th className="px-4 py-3.5">{t("col_verdicts")}</th>
                  <th className="px-4 py-3.5">{t("col_status")}</th>
                  <th className="px-5 py-3.5 text-right">{t("col_action")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {rows.map((item) => {
                  const isContractRow = dirTab === "contracts";
                  const clickable = isContractRow || Boolean(item.verifiedUrl && item.url);
                  const targetVal = isContractRow ? item.address : item.url || "";
                  const sub = isContractRow
                    ? shortAddr(item.address)
                    : item.verifiedUrl && item.url
                      ? item.url.replace(/^https:\/\//, "")
                      : item.displaySub || shortAddr(item.skillHash);

                  return (
                    <tr
                      key={targetVal || item.skillHash || item.name}
                      onClick={clickable ? () => onSelectTarget(isContractRow ? "contract" : "skill", targetVal) : undefined}
                      className={cn(
                        "row-interactive group",
                        clickable && "cursor-pointer hover:bg-slate-50/90",
                      )}
                    >
                      <td className="px-5 py-4">
                        <div className="font-medium text-slate-950">{item.name}</div>
                        <div className="mt-0.5 max-w-[320px] truncate font-mono-tabular text-xs text-slate-500">
                          {sub}
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <span className="inline-flex rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-600">
                          {item.category}
                        </span>
                      </td>
                      <td className="px-4 py-4 font-mono-tabular text-sm">
                        {item.onChainStatus === "unavailable" ? (
                          <span className="text-slate-400">— / — / —</span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            <span className={item.safeCount > 0 ? "font-semibold text-emerald-700" : "text-slate-300"}>
                              {item.safeCount}
                            </span>
                            <span className="text-slate-200">/</span>
                            <span className={item.cautionCount > 0 ? "font-semibold text-amber-700" : "text-slate-300"}>
                              {item.cautionCount}
                            </span>
                            <span className="text-slate-200">/</span>
                            <span className={item.dangerCount > 0 ? "font-semibold text-rose-700" : "text-slate-300"}>
                              {item.dangerCount}
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <Badge variant={riskLevelToVariant(item.riskLevel)} dot>
                          {formatLedgerStatus(item, lang)}
                        </Badge>
                      </td>
                      <td className="px-5 py-4 text-right">
                        {clickable ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 group-hover:text-slate-950">
                            <span>{t("btn_inspect_row")}</span>
                            <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-slate-900" />
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {lang === "zh" ? "未校验链接" : "Unverified"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </Tabs.Root>
    </section>
  );
}
