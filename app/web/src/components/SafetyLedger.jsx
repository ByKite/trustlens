import * as Tabs from "@radix-ui/react-tabs";
import { ArrowUpRight, FileCode2, ShieldCheck } from "lucide-react";
import { Badge, riskLevelToVariant } from "@/components/ui/Badge";
import { shortAddr } from "@/lib/calldata";
import { cn } from "@/lib/utils";

function formatLedgerStatus(item, lang) {
  if (item.onChainStatus === "unavailable") {
    return lang === "zh" ? "暂不可用" : "Unavailable";
  }
  if (item.totalReviews === 1) {
    if (item.safeCount === 1) return lang === "zh" ? "1 位 .ai 投安全票" : "1 .ai Safe";
    if (item.cautionCount === 1) return lang === "zh" ? "1 位 .ai 投谨慎票" : "1 .ai Caution";
    if (item.dangerCount === 1) return lang === "zh" ? "1 位 .ai 投高危票" : "1 .ai Danger";
  }
  if (item.totalReviews > 1) {
    return lang === "zh"
      ? `${item.riskMeta?.zh || "已评审"} (${item.totalReviews})`
      : `${item.riskMeta?.en || "Reviewed"} (${item.totalReviews})`;
  }
  return null;
}

export function SafetyLedger({ directory, dirTab, onDirTabChange, onSelectTarget, lang, t }) {
  const rows = dirTab === "contracts" ? directory?.contracts || [] : directory?.skills || [];

  return (
    <section id="ledger" className="scroll-mt-16 mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Tabs.Root value={dirTab} onValueChange={onDirTabChange}>
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-950">{t("dir_title")}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{t("dir_sub")}</p>
          </div>

          <Tabs.List className="inline-flex w-fit rounded-xl border border-slate-200 bg-white p-0.5 shadow-xs">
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
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                    active
                      ? "bg-slate-950 text-white"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-950",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 font-mono-tabular text-[10px]",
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

        <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
          {/* Mobile stacked list (< 640px) */}
          <div className="divide-y divide-slate-200/70 sm:hidden">
            {rows.map((item) => {
              const isContractRow = dirTab === "contracts";
              const clickable = isContractRow || Boolean(item.verifiedUrl && item.url);
              const targetVal = isContractRow ? item.address : item.url || "";
              const sub = isContractRow
                ? shortAddr(item.address)
                : item.verifiedUrl && item.url
                  ? item.url.replace(/^https:\/\//, "")
                  : item.displaySub || shortAddr(item.skillHash);
              const statusLabel = formatLedgerStatus(item, lang);

              return (
                <div
                  key={targetVal || item.skillHash || item.name}
                  onClick={clickable ? () => onSelectTarget(isContractRow ? "contract" : "skill", targetVal) : undefined}
                  className={cn("p-4", clickable && "cursor-pointer active:bg-slate-50")}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-950">{item.name}</div>
                      <div className="mt-0.5 truncate font-mono-tabular text-xs text-slate-400">{sub}</div>
                    </div>
                    <span className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                      {item.category}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    {statusLabel ? (
                      <Badge variant={riskLevelToVariant(item.riskLevel)} dot>
                        {statusLabel}
                      </Badge>
                    ) : (
                      <span className="text-xs text-slate-400">{t("unreviewed_short")}</span>
                    )}
                    {clickable && <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400" />}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop 4-column table (>= 640px) */}
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-semibold tracking-wide text-slate-500">
                  <th className="px-5 py-3">{t("col_target")}</th>
                  <th className="px-4 py-3">{t("col_category")}</th>
                  <th className="px-4 py-3">{t("col_status")}</th>
                  <th className="px-5 py-3 text-right">{t("col_action")}</th>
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
                  const statusLabel = formatLedgerStatus(item, lang);

                  return (
                    <tr
                      key={targetVal || item.skillHash || item.name}
                      onClick={clickable ? () => onSelectTarget(isContractRow ? "contract" : "skill", targetVal) : undefined}
                      className={cn(
                        "row-interactive group",
                        clickable && "cursor-pointer hover:bg-slate-50/90",
                      )}
                    >
                      <td className="px-5 py-3">
                        <div className="text-sm font-medium text-slate-950">{item.name}</div>
                        <div className="mt-0.5 max-w-[340px] truncate font-mono-tabular text-xs text-slate-400">
                          {sub}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-600">
                          {item.category}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {statusLabel ? (
                          <Badge variant={riskLevelToVariant(item.riskLevel)} dot>
                            {statusLabel}
                          </Badge>
                        ) : (
                          <span className="text-xs text-slate-400">{t("unreviewed_short")}</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {clickable ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 group-hover:text-slate-950">
                            <span>{t("btn_inspect_row")}</span>
                            <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-slate-900" />
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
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
