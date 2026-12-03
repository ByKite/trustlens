import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Toaster } from "sonner";
import { ExternalLink } from "lucide-react";
import { Header } from "@/components/Header";
import { ScannerHero } from "@/components/ScannerHero";
import { DossierWorkspace } from "@/components/DossierWorkspace";
import { SafetyLedger } from "@/components/SafetyLedger";
import { AgentSection } from "@/components/AgentSection";
import { ProjectAboutModal } from "@/components/ProjectAboutModal";
import { I18N } from "@/lib/i18n";
import {
  buildLocalVerifiedBawPreview,
  decodeAndVerifyReviewCalldata,
  encodeReviewCalldataLocally,
  keccak256Utf8,
  precheckContractAddressClient,
  precheckSkillUrlClient,
  shortAddr,
  utf8ByteLength,
} from "@/lib/calldata";

export function App() {
  const [lang, setLang] = useState(() => localStorage.getItem("trustlens_lang") || "zh");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [mode, setMode] = useState("contract");
  const [dirTab, setDirTab] = useState("contracts");
  const [inputValue, setInputValue] = useState("");

  const [config, setConfig] = useState(null);
  const [stats, setStats] = useState(null);
  const [directory, setDirectory] = useState({ onChainAvailable: true, contracts: [], skills: [] });

  const [isInspecting, setIsInspecting] = useState(false);
  const [inspectError, setInspectError] = useState(null);
  const [report, setReport] = useState(null);
  const [verifiedTarget, setVerifiedTarget] = useState(null);

  // Verdict workbench form state (explicit selection required)
  const [selectedVerdict, setSelectedVerdict] = useState(null);
  const [reasonCode, setReasonCode] = useState(1);
  const [note, setNote] = useState("");
  const [fromAddr, setFromAddr] = useState("");
  const [execTab, setExecTab] = useState("baw");
  const [hasInjectedWallet, setHasInjectedWallet] = useState(false);

  // Browser wallet submission state
  const [walletStatus, setWalletStatus] = useState(null);
  const [submittingWalletTx, setSubmittingWalletTx] = useState(false);

  // Monotonic guards against in-flight race conditions and wallet chain/form drift
  const inspectSeqRef = useRef(0);
  const formVersionRef = useRef(0);
  const latestInputRef = useRef("");
  const verifiedTargetRef = useRef(null);
  const submittingWalletRef = useRef(false);
  const walletEventsWiredRef = useRef(false);
  const reasonTouchedRef = useRef(false);
  const tabTouchedRef = useRef(false);
  const binanceProviderRef = useRef(null);

  const t = useCallback(
    (key) => (I18N[lang] && I18N[lang][key]) || I18N.en[key] || key,
    [lang],
  );

  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    localStorage.setItem("trustlens_lang", lang);
  }, [lang]);

  // Discover Binance Wallet (EIP-6963 / binancew3w) or injected browser wallet; auto-default to 1-click wallet only when detected
  useEffect(() => {
    const checkInjected = () => {
      const p = binanceProviderRef.current || window.binancew3w?.ethereum || window.ethereum;
      if (p) {
        setHasInjectedWallet(true);
        if (!tabTouchedRef.current) setExecTab("wallet");
      }
    };
    const onAnnounce = (ev) => {
      const detail = ev?.detail;
      if (!detail?.provider) return;
      const rdns = String(detail.info?.rdns || "").toLowerCase();
      const name = String(detail.info?.name || "").toLowerCase();
      if (rdns.includes("binance") || name.includes("binance")) {
        binanceProviderRef.current = detail.provider;
      }
      checkInjected();
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    checkInjected();
    return () => window.removeEventListener("eip6963:announceProvider", onAnnounce);
  }, []);

  const loadGlobalData = useCallback(async () => {
    const [cfgRes, statsRes, dirRes] = await Promise.all([
      fetch("/api/config").catch(() => null),
      fetch("/api/stats").catch(() => null),
      fetch("/api/directory").catch(() => null),
    ]);
    if (cfgRes?.ok) setConfig(await cfgRes.json());
    if (statsRes?.ok) setStats(await statsRes.json());
    if (dirRes?.ok) setDirectory(await dirRes.json());
  }, []);

  const resetFormForTargetSwitch = useCallback(() => {
    formVersionRef.current += 1;
    reasonTouchedRef.current = false;
    setSelectedVerdict(null);
    setNote("");
    setWalletStatus(null);
  }, []);

  const runInspection = useCallback(
    async (rawVal, forcedMode = null) => {
      const value = String(rawVal || "").trim();
      if (!value) return;

      let requestedKind = forcedMode || mode;
      if (!forcedMode) {
        if (/^https:\/\//i.test(value)) requestedKind = "skill";
        else if (/^0x[a-fA-F0-9]{40}$/.test(value)) requestedKind = "contract";
      }
      if (requestedKind !== mode) setMode(requestedKind);

      setInputValue(value);
      latestInputRef.current = value;

      const targetIdentityKey = (k, ref) =>
        k === "contract" ? `contract:${ref.toLowerCase()}` : `skill:${ref}`;
      const prevKey = verifiedTargetRef.current
        ? targetIdentityKey(verifiedTargetRef.current.kind, verifiedTargetRef.current.targetRef)
        : null;

      let normalizedNextRef = value;
      if (requestedKind === "skill") {
        try {
          normalizedNextRef = precheckSkillUrlClient(value, lang);
        } catch {}
      }
      const nextKey = targetIdentityKey(requestedKind, normalizedNextRef);
      if (prevKey !== nextKey) {
        resetFormForTargetSwitch();
      }

      const seq = ++inspectSeqRef.current;
      formVersionRef.current += 1;
      verifiedTargetRef.current = null;
      setVerifiedTarget(null);
      setReport(null);
      setInspectError(null);
      setIsInspecting(true);

      try {
        let requestedTarget;
        let localSkillHash = null;
        let resp;

        if (requestedKind === "contract") {
          requestedTarget = precheckContractAddressClient(value, lang);
          resp = await fetch(`/api/inspect/contract/${encodeURIComponent(requestedTarget)}`);
        } else {
          requestedTarget = precheckSkillUrlClient(value, lang);
          localSkillHash = keccak256Utf8(requestedTarget);
          resp = await fetch("/api/inspect/skill", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: requestedTarget }),
          });
        }

        const data = await resp.json();
        if (seq !== inspectSeqRef.current || latestInputRef.current !== value) return;
        if (!resp.ok) throw new Error(data.error || "Inspection failed");
        if (data.kind !== requestedKind) throw new Error("Inspection response kind mismatch");

        let vTarget;
        if (requestedKind === "contract") {
          if (!data.address || data.address.toLowerCase() !== requestedTarget.toLowerCase()) {
            throw new Error("Inspection response address does not match requested target");
          }
          vTarget = Object.freeze({ kind: "contract", targetRef: data.address, skillHash: null });
        } else {
          if (data.url !== requestedTarget) {
            throw new Error("Inspection response Skill URL does not match requested URL");
          }
          if (String(data.skillHash || "").toLowerCase() !== localSkillHash.toLowerCase()) {
            throw new Error("Inspection response skillHash does not match local Keccak-256(URL)");
          }
          vTarget = Object.freeze({ kind: "skill", targetRef: requestedTarget, skillHash: localSkillHash });
        }

        verifiedTargetRef.current = vTarget;
        setVerifiedTarget(vTarget);
        setReport(data);
      } catch (err) {
        if (seq !== inspectSeqRef.current) return;
        verifiedTargetRef.current = null;
        setVerifiedTarget(null);
        setReport(null);
        setInspectError(String(err?.message || err));
      } finally {
        if (seq === inspectSeqRef.current) setIsInspecting(false);
      }
    },
    [lang, mode, resetFormForTargetSwitch],
  );

  // Initial load: fetch global data + inspect URL ?contract= or default TrustLensRegistry
  useEffect(() => {
    let active = true;
    (async () => {
      await loadGlobalData();
      if (!active) return;
      const params = new URLSearchParams(window.location.search);
      const qContract = params.get("contract");
      const qSkill = params.get("skill");
      if (qSkill) {
        await runInspection(qSkill, "skill");
      } else {
        const target = qContract || "0x562da67F4aD49986F2e61Fa8758FCCC9323B34fA";
        await runInspection(target, "contract");
      }
    })();
    return () => {
      active = false;
    };
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleModeChange = (nextMode) => {
    if (nextMode === mode) return;
    inspectSeqRef.current += 1;
    formVersionRef.current += 1;
    verifiedTargetRef.current = null;
    setMode(nextMode);
    setInputValue("");
    latestInputRef.current = "";
    setReport(null);
    setVerifiedTarget(null);
    setInspectError(null);
    setIsInspecting(false);
    resetFormForTargetSwitch();
  };

  const handleInputChange = (nextVal) => {
    setInputValue(nextVal);
    latestInputRef.current = nextVal.trim();
    // Editing input immediately cancels in-flight inspect and invalidates pending signing state
    inspectSeqRef.current += 1;
    formVersionRef.current += 1;
    verifiedTargetRef.current = null;
    setVerifiedTarget(null);
    setReport(null);
    setInspectError(null);
    setIsInspecting(false);
    resetFormForTargetSwitch();
  };

  // Bump formVersion whenever review form parameters change
  const handleSelectVerdict = (v) => {
    formVersionRef.current += 1;
    setSelectedVerdict(v);
    if (!reasonTouchedRef.current) {
      const isSkill = verifiedTargetRef.current?.kind === "skill";
      const autoReason = isSkill ? (v === 1 ? 0 : 5) : v === 1 ? 1 : v === 2 ? 2 : 3;
      setReasonCode(autoReason);
    }
  };
  const handleReasonChange = (r) => {
    formVersionRef.current += 1;
    reasonTouchedRef.current = true;
    setReasonCode(r);
  };
  const handleExecTabChange = (nextTab) => {
    tabTouchedRef.current = true;
    setExecTab(nextTab);
  };
  const handleNoteChange = (val) => {
    formVersionRef.current += 1;
    setNote(val);
  };
  const handleFromAddrChange = (val) => {
    formVersionRef.current += 1;
    setFromAddr(val);
  };

  // Pure local encoding + independent round-trip decoding verification
  const txDerived = useMemo(() => {
    if (!report || !verifiedTarget) {
      return { snapshot: null, error: null, previewCmd: "—", agentPromptCmd: "—" };
    }
    if (report.kind === "contract" && !report.isContract) {
      const msg =
        lang === "zh"
          ? "该地址无合约代码（普通 EOA），合约层禁止对其提交评审"
          : "Target has no deployed code (EOA); registry rejects reviews.";
      return { snapshot: null, error: msg, previewCmd: `# ${msg}`, agentPromptCmd: "—" };
    }
    if (![1, 2, 3].includes(selectedVerdict)) {
      const msg = t("select_verdict_first");
      return { snapshot: null, error: msg, previewCmd: `# ${msg}`, agentPromptCmd: "—" };
    }
    const trimmedNote = note.trim();
    const nBytes = utf8ByteLength(trimmedNote);
    if (nBytes > 280) {
      const msg =
        lang === "zh"
          ? `备注超出 280 字节限制（当前 ${nBytes} B），请精简后再提交`
          : `Note exceeds 280 UTF-8 bytes (${nBytes} B)`;
      return { snapshot: null, error: msg, previewCmd: `# ${msg}`, agentPromptCmd: "—" };
    }
    const trimmedFrom = fromAddr.trim();
    if (trimmedFrom && !/^0x[a-fA-F0-9]{40}$/.test(trimmedFrom)) {
      const msg =
        lang === "zh"
          ? "Agentic Wallet 地址格式错误（须为 0x 开头 42 位十六进制地址，或留空）"
          : "Invalid BSC 'from' address (must be 0x + 40 hex chars, or leave blank)";
      return { snapshot: null, error: msg, previewCmd: `# ${msg}`, agentPromptCmd: "—" };
    }
    if (verifiedTarget.kind === "skill" && utf8ByteLength(verifiedTarget.targetRef) > 200) {
      const msg =
        lang === "zh"
          ? "Skill URL 超出 200 UTF-8 字节上限"
          : "Skill URL exceeds 200 UTF-8 bytes limit";
      return { snapshot: null, error: msg, previewCmd: `# ${msg}`, agentPromptCmd: "—" };
    }

    try {
      const encoded = encodeReviewCalldataLocally({
        kind: verifiedTarget.kind,
        targetRef: verifiedTarget.targetRef,
        verdict: selectedVerdict,
        reasonCode,
        note: trimmedNote,
      });
      const verified = decodeAndVerifyReviewCalldata(
        {
          kind: verifiedTarget.kind,
          targetRef: verifiedTarget.targetRef,
          skillHash: verifiedTarget.skillHash,
          verdict: selectedVerdict,
          reasonCode,
          note: trimmedNote,
        },
        encoded,
        config,
      );
      const snapshot = Object.freeze({ formVersion: formVersionRef.current, ...verified });
      const previewCmd = buildLocalVerifiedBawPreview(snapshot, trimmedFrom || null, lang);
      const vLabel =
        lang === "zh"
          ? { 1: "安全", 2: "谨慎", 3: "高危避坑" }[snapshot.verdict]
          : { 1: "Safe", 2: "Caution", 3: "Danger" }[snapshot.verdict];
      const noteJson = JSON.stringify(snapshot.note || "");
      const agentPromptCmd =
        snapshot.kind === "contract"
          ? lang === "zh"
            ? `请用我已绑定的 BSC Agentic Wallet（.ai）调用 TrustLens 合约 ${snapshot.to}（BSC 主网 chainId=56，转账 0 BNB，无授权）：\n方法：reviewContract(address,uint8,uint8,string)\n参数：目标 ${snapshot.targetRef}，结论 ${snapshot.verdict}（${vLabel}），理由码 ${snapshot.reasonCode}，备注 ${noteJson}\ncalldata：${snapshot.calldata}\n请先做交易模拟与安全预览给我确认，确认后再提交上链。`
            : `Use my connected BSC Agentic Wallet (.ai) to call TrustLens contract ${snapshot.to} on BSC Mainnet (chainId=56, value=0 BNB, zero approvals):\nMethod: reviewContract(address,uint8,uint8,string)\nArgs: target=${snapshot.targetRef}, verdict=${snapshot.verdict} (${vLabel}), reasonCode=${snapshot.reasonCode}, note=${noteJson}\nCalldata: ${snapshot.calldata}\nSimulate and show me the transaction preview first, and wait for my confirmation before executing.`
          : lang === "zh"
            ? `请用我已绑定的 BSC Agentic Wallet（.ai）调用 TrustLens 合约 ${snapshot.to}（BSC 主网 chainId=56，转账 0 BNB，无授权）：\n方法：reviewSkill(bytes32,string,uint8,uint8,string)\n参数：skillHash ${snapshot.skillHash}，skillUri ${JSON.stringify(snapshot.targetRef)}，结论 ${snapshot.verdict}（${vLabel}），理由码 ${snapshot.reasonCode}，备注 ${noteJson}\ncalldata：${snapshot.calldata}\n请先做交易模拟与安全预览给我确认，确认后再提交上链。`
            : `Use my connected BSC Agentic Wallet (.ai) to call TrustLens contract ${snapshot.to} on BSC Mainnet (chainId=56, value=0 BNB, zero approvals):\nMethod: reviewSkill(bytes32,string,uint8,uint8,string)\nArgs: skillHash=${snapshot.skillHash}, skillUri=${JSON.stringify(snapshot.targetRef)}, verdict=${snapshot.verdict} (${vLabel}), reasonCode=${snapshot.reasonCode}, note=${noteJson}\nCalldata: ${snapshot.calldata}\nSimulate and show me the transaction preview first, and wait for my confirmation before executing.`;
      return { snapshot, error: null, previewCmd, agentPromptCmd };
    } catch (err) {
      const msg = String(err?.message || err);
      return { snapshot: null, error: msg, previewCmd: `# ${msg}`, agentPromptCmd: "—" };
    }
  }, [report, verifiedTarget, selectedVerdict, reasonCode, note, fromAddr, config, lang, t]);

  const handleSubmitBrowserWallet = useCallback(async () => {
    if (submittingWalletRef.current) return;
    const snapshot = txDerived.snapshot;
    if (!snapshot || snapshot.formVersion !== formVersionRef.current || !snapshot.calldata || !snapshot.to) {
      setWalletStatus({
        type: "err",
        message:
          lang === "zh"
            ? "当前评审交易尚未通过本地解码校验或未选择结论，请核对后再提交。"
            : "Calldata is not verified or verdict not selected.",
      });
      return;
    }

    const provider = binanceProviderRef.current || window.binancew3w?.ethereum || window.ethereum;
    if (!provider) {
      setWalletStatus({
        type: "err",
        message:
          lang === "zh"
            ? "未检测到浏览器钱包。直接点「钱包 Agent 对话」复制指令发给币安钱包 Agent 即可，无需重新登录。"
            : "No browser wallet detected. Switch to Wallet Agent to copy the prompt for your connected Binance wallet Agent.",
      });
      return;
    }

    if (!walletEventsWiredRef.current && typeof provider.on === "function") {
      walletEventsWiredRef.current = true;
      provider.on("chainChanged", (newChainId) => {
        if (String(newChainId || "").toLowerCase() !== "0x38") {
          formVersionRef.current += 1;
          setWalletStatus({
            type: "err",
            message:
              lang === "zh"
                ? "钱包已离开 BSC 主网，待签名流程已中止，请切回 BSC（56）后重试。"
                : "Wallet left BSC Mainnet; signing aborted. Switch back to BSC (56).",
          });
        }
      });
    }

    submittingWalletRef.current = true;
    setSubmittingWalletTx(true);

    const assertStillCurrent = () => {
      if (formVersionRef.current !== snapshot.formVersion) {
        throw new Error(
          lang === "zh"
            ? "目标、网络或表单内容在连接钱包期间已变更，已取消签名，请重新核对。"
            : "Target, chain, or form changed during wallet connection; signing cancelled.",
        );
      }
    };

    try {
      setWalletStatus({
        type: "",
        message: lang === "zh" ? "正在连接钱包并核验 BSC 主网…" : "Connecting wallet and checking BSC Mainnet…",
      });
      const accounts = await provider.request({ method: "eth_requestAccounts" });
      assertStillCurrent();
      const account = accounts[0];

      let chainId = await provider.request({ method: "eth_chainId" });
      assertStillCurrent();
      if (chainId.toLowerCase() !== "0x38") {
        await provider.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: "0x38" }],
        });
        chainId = await provider.request({ method: "eth_chainId" });
        if (chainId.toLowerCase() !== "0x38") {
          throw new Error(lang === "zh" ? "钱包未切换到 BSC 主网（0x38）" : "Wallet is not on BSC Mainnet (0x38)");
        }
        assertStillCurrent();
      }

      const balData = "0x70a08231" + account.slice(2).toLowerCase().padStart(64, "0");
      const balHex = await provider.request({
        method: "eth_call",
        params: [{ to: config.agentIdContract, data: balData }, "latest"],
      });
      assertStillCurrent();
      if (BigInt(balHex || "0x0") === 0n) {
        setWalletStatus({
          type: "err",
          message:
            lang === "zh"
              ? `当前钱包 ${shortAddr(account)} 未持有币安 Agent ID（.ai），请先在币安钱包领取后再评审。`
              : `Wallet ${shortAddr(account)} does not hold a Binance Agent ID (.ai).`,
        });
        return;
      }

      const finalChain = await provider.request({ method: "eth_chainId" });
      if (finalChain.toLowerCase() !== "0x38") {
        throw new Error(lang === "zh" ? "提交前网络已离开 BSC 主网，已中止交易" : "Network left BSC before send");
      }
      assertStillCurrent();

      setWalletStatus({
        type: "",
        message:
          lang === "zh"
            ? `请在钱包中确认：合约 ${shortAddr(snapshot.to)}，转账 0 BNB…`
            : `Confirm in wallet: registry ${shortAddr(snapshot.to)}, value 0 BNB…`,
      });
      const txHash = await provider.request({
        method: "eth_sendTransaction",
        params: [{ from: account, to: snapshot.to, value: "0x0", data: snapshot.calldata }],
      });

      setWalletStatus({
        type: "",
        message: lang === "zh" ? "已广播至 BSC 主网，等待区块确认：" : "Broadcasted to BSC, waiting for receipt:",
        txHash,
      });

      const receiptSeq = inspectSeqRef.current;
      let receipt = null;
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 2500));
        try {
          receipt = await provider.request({
            method: "eth_getTransactionReceipt",
            params: [txHash],
          });
        } catch {
          receipt = null;
        }
        if (receipt) break;
      }

      if (!receipt) {
        setWalletStatus({
          type: "",
          message: lang === "zh" ? "交易已广播（暂未查到回执，请在 BscScan 查看）：" : "Broadcasted (receipt pending):",
          txHash,
        });
        return;
      }

      if (String(receipt.status || "").toLowerCase() !== "0x1") {
        setWalletStatus({
          type: "err",
          message: lang === "zh" ? "交易在链上已回滚，请确认持有有效 .ai：" : "Transaction reverted on-chain:",
          txHash,
        });
        return;
      }

      const blockNum = receipt.blockNumber ? parseInt(receipt.blockNumber, 16) : null;
      setWalletStatus({
        type: "ok",
        message:
          lang === "zh"
            ? `链上已确认${blockNum ? `（区块 #${blockNum}）` : ""}：`
            : `Confirmed on BSC${blockNum ? ` (block #${blockNum})` : ""}:`,
        txHash,
      });

      setTimeout(async () => {
        await loadGlobalData();
        if (inspectSeqRef.current === receiptSeq && verifiedTargetRef.current?.targetRef === snapshot.targetRef) {
          await runInspection(snapshot.targetRef, snapshot.kind);
        }
      }, 46_000);
    } catch (err) {
      setWalletStatus({ type: "err", message: String(err?.message || err) });
    } finally {
      submittingWalletRef.current = false;
      setSubmittingWalletTx(false);
    }
  }, [txDerived.snapshot, config, lang, loadGlobalData, runInspection]);

  const quickPicks = useMemo(() => {
    if (mode === "contract") {
      return (directory.contracts || []).slice(0, 3).map((c) => ({ label: c.name, val: c.address }));
    }
    return (directory.skills || [])
      .filter((s) => s.verifiedUrl && s.url)
      .slice(0, 3)
      .map((s) => ({ label: s.name, val: s.url }));
  }, [mode, directory]);

  const handleSelectLedgerTarget = (kind, val) => {
    runInspection(val, kind);
    const bench = document.getElementById("bench");
    if (bench) bench.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-slate-950">
      <Toaster position="bottom-right" richColors closeButton />

      <Header
        lang={lang}
        onToggleLang={() => setLang((prev) => (prev === "zh" ? "en" : "zh"))}
        onOpenAbout={() => setAboutOpen(true)}
        t={t}
      />

      <ProjectAboutModal
        open={aboutOpen}
        onOpenChange={setAboutOpen}
        config={config}
        lang={lang}
        t={t}
      />

      <main>
        <ScannerHero
          mode={mode}
          onModeChange={handleModeChange}
          inputValue={inputValue}
          onInputChange={handleInputChange}
          onSubmit={(val) => runInspection(val)}
          isInspecting={isInspecting}
          quickPicks={quickPicks}
          onSelectQuickPick={(val) => runInspection(val, mode)}
          t={t}
        />

        <DossierWorkspace
          lang={lang}
          t={t}
          config={config}
          stats={stats}
          directory={directory}
          isInspecting={isInspecting}
          inspectError={inspectError}
          report={report}
          selectedVerdict={selectedVerdict}
          onSelectVerdict={handleSelectVerdict}
          reasonCode={reasonCode}
          onReasonChange={handleReasonChange}
          note={note}
          onNoteChange={handleNoteChange}
          fromAddr={fromAddr}
          onFromAddrChange={handleFromAddrChange}
          execTab={execTab}
          onExecTabChange={handleExecTabChange}
          hasInjectedWallet={hasInjectedWallet}
          encodedSnapshot={txDerived.snapshot}
          txStatusError={txDerived.error}
          previewCmd={txDerived.previewCmd}
          agentPromptCmd={txDerived.agentPromptCmd}
          walletStatus={walletStatus}
          submittingWalletTx={submittingWalletTx}
          onSubmitBrowserWallet={handleSubmitBrowserWallet}
        />

        <SafetyLedger
          directory={directory}
          dirTab={dirTab}
          onDirTabChange={setDirTab}
          onSelectTarget={handleSelectLedgerTarget}
          lang={lang}
          t={t}
        />

        <AgentSection liveUrl={config?.liveUrl} lang={lang} t={t} />
      </main>

      <footer className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <img src="/brand-mark.png" alt="TrustLens" width={18} height={18} className="h-4.5 w-4.5 rounded" />
              <span className="font-semibold text-slate-900">TrustLens</span>
              <span className="text-slate-300">·</span>
              <span>{t("footer_ownerless")}</span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
              {config?.bscscanContractUrl && (
                <a
                  href={config.bscscanContractUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono-tabular hover:text-slate-950"
                >
                  <span>{shortAddr(config.registryContract)}</span>
                  <ExternalLink className="h-3 w-3 text-slate-400" />
                </a>
              )}
              <a
                href="https://github.com/ByKite/trustlens"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-slate-950"
              >
                <span>GitHub</span>
                <ExternalLink className="h-3 w-3 text-slate-400" />
              </a>
              <a href="/SKILL.md" target="_blank" rel="noopener noreferrer" className="hover:text-slate-950">
                SKILL.md
              </a>
            </div>
          </div>
          <p className="mt-3 text-[11px] text-slate-400">{t("footer_disclaimer")}</p>
        </div>
      </footer>
    </div>
  );
}
export default App;
