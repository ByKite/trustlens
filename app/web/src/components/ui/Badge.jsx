import { cn } from "@/lib/utils";

const VARIANTS = {
  safe: "bg-emerald-50 text-emerald-800 border-emerald-200/90",
  caution: "bg-amber-50 text-amber-800 border-amber-200/90",
  danger: "bg-rose-50 text-rose-800 border-rose-200/90",
  neutral: "bg-slate-100 text-slate-600 border-slate-200/90",
  info: "bg-sky-50 text-sky-800 border-sky-200/90",
  amber: "bg-amber-50 text-amber-900 border-amber-300/80",
};

const DOTS = {
  safe: "bg-emerald-500",
  caution: "bg-amber-500",
  danger: "bg-rose-500",
  neutral: "bg-slate-400",
  info: "bg-sky-500",
  amber: "bg-amber-500",
};

export function riskLevelToVariant(level) {
  if (level === 1) return "safe";
  if (level === 2) return "caution";
  if (level === 3) return "danger";
  return "neutral";
}

export function autoLevelToVariant(level) {
  if (level === "clean") return "safe";
  if (level === "caution") return "caution";
  if (level === "danger") return "danger";
  return "neutral";
}

export function Badge({ variant = "neutral", dot = false, className, children }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight whitespace-nowrap",
        VARIANTS[variant] || VARIANTS.neutral,
        className,
      )}
    >
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", DOTS[variant] || DOTS.neutral)} />}
      {children}
    </span>
  );
}
