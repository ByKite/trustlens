import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function ReasonSelect({ value, onChange, reasons = [], lang = "zh" }) {
  return (
    <Select.Root value={String(value)} onValueChange={(v) => onChange(Number(v))}>
      <Select.Trigger
        aria-label={lang === "zh" ? "主要依据" : "Primary Reason"}
        className={cn(
          "btn-tactile flex h-10 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900",
          "hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400",
        )}
      >
        <Select.Value />
        <Select.Icon className="text-slate-400">
          <ChevronDown className="h-4 w-4" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper"
          sideOffset={6}
          className="z-50 max-h-72 w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-lg shadow-slate-900/10"
        >
          <Select.Viewport>
            {reasons.map((r) => (
              <Select.Item
                key={r.code}
                value={String(r.code)}
                className={cn(
                  "relative flex cursor-pointer select-none items-center rounded-lg py-2 pl-8 pr-3 text-sm text-slate-700 outline-none",
                  "data-[highlighted]:bg-slate-100 data-[highlighted]:text-slate-950 data-[state=checked]:font-medium data-[state=checked]:text-slate-950",
                )}
              >
                <Select.ItemIndicator className="absolute left-2.5 flex items-center text-amber-600">
                  <Check className="h-3.5 w-3.5" />
                </Select.ItemIndicator>
                <Select.ItemText>{lang === "zh" ? r.zh : r.en}</Select.ItemText>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
