import * as Dialog from "@radix-ui/react-dialog";
import { motion, useReducedMotion } from "motion/react";
import {
  Bot,
  ExternalLink,
  FileCode2,
  Fingerprint,
  Lock,
  ScanSearch,
  X,
} from "lucide-react";
import { shortAddr } from "@/lib/calldata";

export function ProjectAboutModal({ open, onOpenChange, config, lang, t }) {
  const reduceMotion = useReducedMotion();

  const pillars = [
    {
      icon: ScanSearch,
      title: t("about_p1_title"),
      body: t("about_p1_body"),
    },
    {
      icon: Fingerprint,
      title: t("about_p2_title"),
      body: t("about_p2_body"),
    },
    {
      icon: Bot,
      title: t("about_p3_title"),
      body: t("about_p3_body"),
    },
    {
      icon: Lock,
      title: t("about_p4_title"),
      body: t("about_p4_body"),
    },
  ];

  const flowSteps = [
    { num: "01", text: t("about_flow_1") },
    { num: "02", text: t("about_flow_2") },
    { num: "03", text: t("about_flow_3") },
  ];

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay asChild>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px]"
          />
        </Dialog.Overlay>

        <Dialog.Content asChild>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 pointer-events-none">
            <motion.div
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
              animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="pointer-events-auto relative flex max-h-[92vh] w-full max-w-[740px] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl shadow-slate-950/15 focus:outline-none"
            >
              {/* Floating close button over hero artwork */}
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={lang === "zh" ? "关闭项目介绍" : "Close project overview"}
                  className="btn-tactile absolute top-3 right-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/90 bg-white/90 text-slate-700 shadow-xs backdrop-blur-sm hover:bg-white hover:text-slate-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/25 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>

              {/* Scrollable body */}
              <div className="overflow-y-auto">
                {/* Bespoke Editorial Hero Artwork (full shield+wafer visible, seamless edge blend) */}
                <div className="relative flex h-44 sm:h-[228px] w-full items-center justify-center overflow-hidden border-b border-slate-200/80 bg-gradient-to-r from-[#eef1f7] via-[#f4f7fd] to-[#eef1f7]">
                  <img
                    src="/about-hero.webp"
                    alt={t("about_image_alt")}
                    loading="lazy"
                    className="h-full w-auto max-w-full object-contain [mask-image:linear-gradient(to_right,transparent,black_7%,black_93%,transparent)]"
                  />
                </div>

                {/* Editorial Content */}
                <div className="p-4 sm:px-6 sm:py-5 space-y-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <img
                        src="/brand-mark.png"
                        alt="TrustLens"
                        width={20}
                        height={20}
                        className="h-5 w-5 rounded-md object-contain"
                      />
                      <span className="text-xs font-semibold tracking-wide text-emerald-700">
                        {t("about_eyebrow")}
                      </span>
                    </div>
                    <Dialog.Title className="mt-1.5 text-lg font-semibold tracking-tight text-slate-950 sm:text-xl">
                      {t("about_title")}
                    </Dialog.Title>
                    <Dialog.Description className="mt-1.5 text-[13px] leading-relaxed text-slate-600">
                      {t("about_lead")}
                    </Dialog.Description>
                  </div>

                  {/* 4 Core Pillars (2x2 clean grid) */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {pillars.map((item) => {
                      const Icon = item.icon;
                      return (
                        <div
                          key={item.title}
                          className="rounded-xl border border-slate-200/85 bg-slate-50/55 p-3"
                        >
                          <div className="flex items-center gap-2">
                            <span className="inline-flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-lg border border-slate-200/90 bg-white text-slate-900">
                              <Icon className="h-3.5 w-3.5" />
                            </span>
                            <h3 className="text-[13px] font-semibold text-slate-950">
                              {item.title}
                            </h3>
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                            {item.body}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* 3-Step Workflow Strip */}
                  <div className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-3">
                    <div className="text-[11px] font-semibold text-slate-500">
                      {t("about_flow_title")}
                    </div>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {flowSteps.map((step) => (
                        <div key={step.num} className="flex items-start gap-2">
                          <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-950 font-mono-tabular text-[10px] font-semibold text-white">
                            {step.num}
                          </span>
                          <span className="text-xs leading-snug text-slate-700">
                            {step.text}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Sticky Footer Bar */}
              <div className="flex flex-col gap-2.5 border-t border-slate-200/80 bg-slate-50/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-slate-600">
                  {config?.bscscanContractUrl && (
                    <a
                      href={config.bscscanContractUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium hover:text-slate-950"
                    >
                      <span>{t("about_link_contract")}</span>
                      <span className="hidden sm:inline font-mono-tabular text-[11px] text-slate-400">
                        {shortAddr(config.registryContract)}
                      </span>
                      <ExternalLink className="h-3 w-3 text-slate-400" />
                    </a>
                  )}
                  <a
                    href="https://github.com/ByKite/trustlens"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium hover:text-slate-950"
                  >
                    <span>GitHub</span>
                    <ExternalLink className="h-3 w-3 text-slate-400" />
                  </a>
                  <a
                    href="/SKILL.md"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium hover:text-slate-950"
                  >
                    <FileCode2 className="h-3.5 w-3.5 text-slate-400" />
                    <span>SKILL.md</span>
                  </a>
                </div>

                <Dialog.Close asChild>
                  <button
                    type="button"
                    className="btn-tactile inline-flex h-9 w-full sm:w-auto items-center justify-center rounded-lg bg-slate-950 px-4 text-xs font-semibold text-white hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/25 cursor-pointer"
                  >
                    {t("about_cta")}
                  </button>
                </Dialog.Close>
              </div>
            </motion.div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
