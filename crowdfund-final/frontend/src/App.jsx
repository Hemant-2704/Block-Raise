import { useState, useEffect, useCallback, useRef } from "react";
import { ethers } from "ethers";
import {
  ABI,
  LOCAL_RPC_URL,
  SUPPORTED_CHAINS,
  fmtEth,
  shortAddr,
  parseCampaign,
  toLocalDateTimeInput,
  extractErrorMessage,
  getSavedAddress,
  saveChainAddress,
} from "./contract";

const STATUS_BADGE = {
  Active: { bg: "rgba(59, 130, 246, 0.12)", color: "#60a5fa", label: "Active" },
  Successful: { bg: "rgba(34, 197, 94, 0.12)", color: "#4ade80", label: "Funded" },
  Failed: { bg: "rgba(239, 68, 68, 0.12)", color: "#f87171", label: "Ended" },
  Cancelled: { bg: "rgba(161, 161, 170, 0.12)", color: "#a1a1aa", label: "Cancelled" },
};

function Toast({ msg, type, txHash, onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 4500);
    return () => clearTimeout(t);
  }, [onClose]);

  const border =
    type === "success" ? "#166534" : type === "error" ? "#7f1d1d" : "#27272a";

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        bottom: 20,
        right: 20,
        zIndex: 999,
        background: "#09090b",
        border: `1px solid ${border}`,
        borderRadius: 10,
        padding: "11px 16px",
        maxWidth: 360,
        fontSize: "0.84rem",
        color:
          type === "error" ? "#fca5a5" : type === "success" ? "#86efac" : "#f4f4f5",
        boxShadow: "0 12px 32px rgba(0,0,0,0.75)",
        cursor: "pointer",
        animation: "slideUp 0.18s ease",
      }}
    >
      <div>{msg}</div>
      {txHash && (
        <div className="mono" style={{ fontSize: "0.72rem", color: "#71717a", marginTop: 4 }}>
          Tx: {shortAddr(txHash)}
        </div>
      )}
    </div>
  );
}

// ─── Start Campaign Modal ─────────────────────────────────────────────────────
function CreateModal({ chain, onClose, onSubmit, busy }) {
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [goal, setGoal] = useState("1.0");
  const [date, setDate] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 7 * 86_400_000))
  );
  const [err, setErr] = useState("");

  const minDt = toLocalDateTimeInput(new Date(Date.now() + 120_000));
  const maxDt = toLocalDateTimeInput(new Date(Date.now() + 364 * 86_400_000));

  const setPresetHours = (hours) => {
    setDate(toLocalDateTimeInput(new Date(Date.now() + hours * 3_600_000)));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      setErr("Please enter a campaign title.");
      return;
    }
    if (!goal || Number(goal) <= 0) {
      setErr(`Please enter a goal greater than 0 ${chain.symbol}.`);
      return;
    }
    const deadlineObj = new Date(date);
    if (!date || Number.isNaN(deadlineObj.getTime()) || deadlineObj <= new Date()) {
      setErr("Please pick a future end date.");
      return;
    }
    setErr("");
    const res = await onSubmit({
      title: title.trim(),
      description: desc.trim(),
      goalAmount: String(goal),
      deadlineDate: deadlineObj,
    });
    if (res?.success) onClose();
    else if (res?.error) setErr(res.error);
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.75)",
        zIndex: 500,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <form
        onSubmit={submit}
        className="card"
        style={{ width: "100%", maxWidth: 460, padding: 24, background: "#09090b" }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 18,
          }}
        >
          <h2 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 600 }}>
            Start a campaign
          </h2>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              color: "#a1a1aa",
              fontSize: "1.3rem",
              cursor: "pointer",
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={{ display: "block", fontSize: "0.8rem", color: "#a1a1aa", marginBottom: 6 }}>
            Campaign title
          </label>
          <input
            className="field-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="What are you raising funds for?"
          />
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={{ display: "block", fontSize: "0.8rem", color: "#a1a1aa", marginBottom: 6 }}>
            Short description
          </label>
          <textarea
            className="field-input"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Share what you're building and how the funds will help..."
            rows={3}
            style={{ resize: "vertical" }}
          />
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={{ display: "block", fontSize: "0.8rem", color: "#a1a1aa", marginBottom: 6 }}>
            Goal ({chain.symbol})
          </label>
          <input
            className="field-input mono"
            type="number"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            min="0.001"
            step="0.001"
          />
        </div>

        <div style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <label style={{ fontSize: "0.8rem", color: "#a1a1aa" }}>End date</label>
            <div style={{ display: "flex", gap: 6 }}>
              {[
                ["1 day", 24],
                ["7 days", 24 * 7],
                ["30 days", 24 * 30],
              ].map(([lbl, hrs]) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => setPresetHours(hrs)}
                  style={{
                    background: "#18181b",
                    border: "1px solid #27272a",
                    color: "#d4d4d8",
                    borderRadius: 6,
                    padding: "2px 8px",
                    fontSize: "0.72rem",
                    cursor: "pointer",
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
          <input
            className="field-input mono"
            type="datetime-local"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            min={minDt}
            max={maxDt}
          />
        </div>

        <div style={{ fontSize: "0.76rem", color: "#71717a", marginBottom: 14 }}>
          Publishing on <strong style={{ color: "#d4d4d8" }}>{chain.name}</strong> · {chain.gasNote}
        </div>

        {err && (
          <div
            style={{
              background: "rgba(239,68,68,0.1)",
              border: "1px solid rgba(239,68,68,0.3)",
              color: "#fca5a5",
              borderRadius: 8,
              padding: "8px 12px",
              fontSize: "0.8rem",
              marginBottom: 14,
            }}
          >
            {err}
          </div>
        )}

        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-white" disabled={busy}>
            {busy ? "Creating..." : "Create Campaign"}
          </button>
        </div>
      </form>
    </div>
  );
}

// ─── Wallet Connection Modal ──────────────────────────────────────────────────
function WalletModal({ onConnectMetaMask, localAccounts, activeAddr, onSelectLocal, onClose }) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.75)",
        zIndex: 550,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div className="card" style={{ width: "100%", maxWidth: 420, padding: 22, background: "#09090b" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: "1.08rem", fontWeight: 600 }}>Connect a wallet</h2>
          <button
            onClick={onClose}
            style={{ background: "none", border: "none", color: "#a1a1aa", fontSize: "1.3rem", cursor: "pointer" }}
          >
            ×
          </button>
        </div>

        <button
          onClick={onConnectMetaMask}
          className="btn btn-white"
          style={{
            width: "100%",
            justifyContent: "space-between",
            padding: "11px 14px",
            marginBottom: 16,
            flexWrap: "wrap",
            whiteSpace: "normal",
            textAlign: "left",
          }}
        >
          <span>Browser Wallet (MetaMask)</span>
          <span style={{ fontSize: "0.73rem", color: "#52525b" }}>Polygon · Base · ETH</span>
        </button>

        {localAccounts.length > 0 && (
          <>
            <div style={{ fontSize: "0.76rem", color: "#71717a", marginBottom: 8 }}>
              Or pick a local test account (free instant testing):
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {localAccounts.map((acc) => {
                const isCurrent = activeAddr?.toLowerCase() === acc.address.toLowerCase();
                return (
                  <button
                    key={acc.index}
                    onClick={() => onSelectLocal(acc.index)}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "9px 12px",
                      borderRadius: 8,
                      background: isCurrent ? "#18181b" : "#111113",
                      border: isCurrent ? "1px solid #52525b" : "1px solid #232327",
                      color: "#f4f4f5",
                      cursor: "pointer",
                      fontSize: "0.82rem",
                    }}
                  >
                    <span>
                      Test User #{acc.index + 1}{" "}
                      <span className="mono" style={{ color: "#71717a", fontSize: "0.75rem" }}>
                        ({shortAddr(acc.address)})
                      </span>
                    </span>
                    <span className="mono" style={{ color: "#4ade80", fontSize: "0.78rem" }}>
                      {acc.balance} ETH
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Dedicated Campaign Detail View ──────────────────────────────────────────
function CampaignDetail({
  c,
  chain,
  contractAddr,
  account,
  hasSigner,
  readContract,
  writeContract,
  onBack,
  onRefresh,
  onToast,
  onNeedWallet,
}) {
  const [amount, setAmount] = useState("0.1");
  const [myContrib, setMyContrib] = useState(null);
  const [contributors, setContributors] = useState([]);
  const [busy, setBusy] = useState(false);
  const [tLeft, setTLeft] = useState(() =>
    Math.max(0, Math.floor(c.deadline - Date.now() / 1000))
  );

  useEffect(() => {
    setTLeft(Math.max(0, Math.floor(c.deadline - Date.now() / 1000)));
  }, [c.deadline]);

  useEffect(() => {
    if (!c.isActive) return;
    const iv = setInterval(() => setTLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(iv);
  }, [c.isActive]);

  const loadDetails = useCallback(async () => {
    const reader = writeContract || readContract;
    if (!reader) return;
    try {
      const addrs = await reader.getContributors(c.id);
      const list = await Promise.all(
        addrs.map(async (addr) => ({
          address: addr,
          amount: await reader.contributions(c.id, addr),
        }))
      );
      setContributors(list);
      if (account) {
        setMyContrib(await reader.contributions(c.id, account));
      } else {
        setMyContrib(null);
      }
    } catch {
      // ignore
    }
  }, [writeContract, readContract, c.id, account]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails, c.raisedWei, c.status]);

  const isCreator =
    Boolean(account) && account.toLowerCase() === c.creator.toLowerCase();
  const expired = tLeft === 0;
  const days = Math.floor(tLeft / 86400);
  const hours = Math.floor((tLeft % 86400) / 3600);
  const mins = Math.floor((tLeft % 3600) / 60);
  const secs = tLeft % 60;
  const timeText =
    days > 0
      ? `${days}d ${hours}h ${mins}m left`
      : hours > 0
      ? `${hours}h ${mins}m ${secs}s left`
      : `${mins}m ${secs}s left`;

  const badge = STATUS_BADGE[c.status] || STATUS_BADGE.Active;

  const sendTx = async (fn, successMsg) => {
    if (!writeContract || !hasSigner) {
      onNeedWallet();
      return;
    }
    setBusy(true);
    try {
      const tx = await fn();
      onToast("Sending transaction...", "info", tx.hash);
      await tx.wait();
      onToast(successMsg, "success", tx.hash);
      await onRefresh();
      await loadDetails();
    } catch (e) {
      onToast(extractErrorMessage(e), "error");
    }
    setBusy(false);
  };

  const handleSendMoney = (e) => {
    e.preventDefault();
    if (!hasSigner) {
      onNeedWallet();
      return;
    }
    const val = Number(amount);
    if (!amount || Number.isNaN(val) || val <= 0) {
      onToast(`Enter an amount greater than 0 ${chain.symbol}.`, "error");
      return;
    }
    sendTx(
      () => writeContract.contribute(c.id, { value: ethers.parseEther(String(amount)) }),
      `Sent ${amount} ${chain.symbol} to "${c.title}"`
    );
  };

  return (
    <div>
      <button
        onClick={onBack}
        className="btn btn-outline btn-sm"
        style={{ marginBottom: 20 }}
      >
        ← All campaigns
      </button>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
          gap: 20,
          alignItems: "start",
        }}
      >
        {/* Left: Campaign story, rules, network & supporters */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="card" style={{ padding: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 10 }}>
              <h1 style={{ margin: 0, fontSize: "1.45rem", fontWeight: 700, lineHeight: 1.25 }}>
                {c.title}
              </h1>
              <span
                style={{
                  background: badge.bg,
                  color: badge.color,
                  fontSize: "0.74rem",
                  fontWeight: 600,
                  padding: "4px 10px",
                  borderRadius: 999,
                  whiteSpace: "nowrap",
                }}
              >
                {badge.label}
              </span>
            </div>

            <div style={{ fontSize: "0.82rem", color: "#71717a", marginBottom: 18 }}>
              Created by <span className="mono" style={{ color: "#d4d4d8" }}>{c.creator}</span>
              {isCreator && <span style={{ color: "#ffffff" }}> (you)</span>}
            </div>

            <div style={{ fontSize: "0.94rem", color: "#d4d4d8", lineHeight: 1.65 }}>
              {c.description || "No description provided for this campaign."}
            </div>
          </div>

          {/* Chain & Rules Info */}
          <div className="card" style={{ padding: 20 }}>
            <div style={{ fontSize: "0.86rem", fontWeight: 600, marginBottom: 12, color: "#fafafa" }}>
              Campaign & Network Details
            </div>

            <div style={{ display: "grid", gap: 10, fontSize: "0.82rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <span style={{ color: "#71717a" }}>Network</span>
                <span style={{ color: "#f4f4f5", textAlign: "right" }}>
                  {chain.name} ({chain.typeLabel})
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <span style={{ color: "#71717a" }}>Why this chain</span>
                <span style={{ color: "#a1a1aa", textAlign: "right", maxWidth: 320 }}>
                  {chain.why}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <span style={{ color: "#71717a" }}>Deadline</span>
                <span className="mono" style={{ color: "#d4d4d8" }}>
                  {new Date(c.deadline * 1000).toLocaleString()}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <span style={{ color: "#71717a" }}>Contract</span>
                <span className="mono" style={{ color: "#a1a1aa" }}>
                  {shortAddr(contractAddr)} (Campaign #{c.id})
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <span style={{ color: "#71717a" }}>Refund policy</span>
                <span style={{ color: "#a1a1aa", textAlign: "right", maxWidth: 320 }}>
                  All-or-nothing: 100% goes to creator if goal is met; otherwise contributors claim full refunds.
                </span>
              </div>
            </div>
          </div>

          {/* Supporters list */}
          <div className="card" style={{ padding: 20 }}>
            <div style={{ fontSize: "0.86rem", fontWeight: 600, marginBottom: 12 }}>
              Supporters ({contributors.length})
            </div>
            {contributors.length === 0 ? (
              <div style={{ fontSize: "0.84rem", color: "#71717a" }}>
                No one has contributed yet. Be the first to back this campaign.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {contributors.map((b) => {
                  const isMe =
                    account && b.address.toLowerCase() === account.toLowerCase();
                  return (
                    <div
                      key={b.address}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "8px 10px",
                        borderRadius: 8,
                        background: "#111113",
                        border: "1px solid #232327",
                        fontSize: "0.8rem",
                      }}
                    >
                      <span className="mono" style={{ color: "#d4d4d8" }}>
                        {shortAddr(b.address)}
                        {isMe && (
                          <span style={{ color: "#4ade80", marginLeft: 6 }}>(you)</span>
                        )}
                      </span>
                      <span className="mono" style={{ color: b.amount === 0n ? "#71717a" : "#ffffff", fontWeight: 600 }}>
                        {b.amount === 0n ? "Refunded" : `${fmtEth(b.amount)} ${chain.symbol}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Funding & Actions box */}
        <div className="card" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <div style={{ fontSize: "1.6rem", fontWeight: 700 }} className="mono">
              {c.raisedFmt} {chain.symbol}
            </div>
            <div style={{ fontSize: "0.84rem", color: "#a1a1aa", marginTop: 2 }}>
              raised of {c.goalFmt} {chain.symbol} goal ({c.pct}%)
            </div>

            <div style={{ height: 8, background: "#1c1c20", borderRadius: 99, overflow: "hidden", marginTop: 12 }}>
              <div
                style={{
                  height: "100%",
                  width: `${c.pct}%`,
                  background: c.isSuccess ? "#22c55e" : c.isFailed || c.isCancelled ? "#71717a" : "#ffffff",
                  borderRadius: 99,
                  transition: "width 0.35s ease",
                }}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", color: "#a1a1aa", marginTop: 10 }}>
              <span>{contributors.length} {contributors.length === 1 ? "supporter" : "supporters"}</span>
              {c.isActive && !expired && <span>{timeText}</span>}
              {c.isActive && expired && <span style={{ color: "#fbbf24" }}>Deadline passed</span>}
              {!c.isActive && <span>Closed</span>}
            </div>
          </div>

          {c.isActive && !expired && (
            <form
              onSubmit={handleSendMoney}
              style={{
                background: "#111113",
                border: "1px solid #232327",
                borderRadius: 10,
                padding: 14,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <span style={{ fontSize: "0.82rem", fontWeight: 500 }}>Send funds ({chain.symbol})</span>
                <div style={{ display: "flex", gap: 5 }}>
                  {["0.05", "0.1", "0.5", "1"].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setAmount(p)}
                      className="mono"
                      style={{
                        background: amount === p ? "#27272a" : "transparent",
                        border: "1px solid #27272a",
                        color: amount === p ? "#ffffff" : "#a1a1aa",
                        borderRadius: 6,
                        padding: "3px 8px",
                        fontSize: "0.72rem",
                        cursor: "pointer",
                      }}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <input
                className="field-input mono"
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                min="0.001"
                step="0.001"
                style={{ background: "#09090b", marginBottom: 10 }}
              />

              <button
                type="submit"
                className="btn btn-white"
                disabled={busy}
                style={{ width: "100%", padding: "10px 14px" }}
              >
                {busy ? "Sending..." : hasSigner ? `Send ${amount || "0"} ${chain.symbol}` : "Connect Wallet & Send"}
              </button>

              <div style={{ fontSize: "0.74rem", color: "#71717a", marginTop: 8 }}>
                Network: {chain.shortName} · {chain.gasNote}
              </div>
            </form>
          )}

          {myContrib !== null && myContrib > 0n && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 8,
                background: "#111113",
                border: "1px solid #232327",
                fontSize: "0.82rem",
                color: "#d4d4d8",
              }}
            >
              Your contribution:{" "}
              <strong className="mono" style={{ color: "#ffffff" }}>
                {fmtEth(myContrib)} {chain.symbol}
              </strong>
            </div>
          )}

          {hasSigner && isCreator && c.isSuccess && !c.withdrawn && (
            <button
              className="btn btn-green"
              disabled={busy}
              onClick={() =>
                sendTx(
                  () => writeContract.withdraw(c.id),
                  `Withdrew ${c.raisedFmt} ${chain.symbol}`
                )
              }
            >
              Withdraw {c.raisedFmt} {chain.symbol}
            </button>
          )}

          {c.isSuccess && c.withdrawn && (
            <div style={{ fontSize: "0.84rem", color: "#4ade80" }}>
              Goal reached — creator has withdrawn the funds.
            </div>
          )}

          {hasSigner && (c.isFailed || c.isCancelled) && myContrib !== null && myContrib > 0n && (
            <button
              className="btn btn-amber"
              disabled={busy}
              onClick={() =>
                sendTx(
                  () => writeContract.claimRefund(c.id),
                  `Refunded ${fmtEth(myContrib)} ${chain.symbol}`
                )
              }
            >
              Claim full refund ({fmtEth(myContrib)} {chain.symbol})
            </button>
          )}

          {hasSigner && c.isActive && expired && (
            <button
              className="btn btn-amber"
              disabled={busy}
              onClick={() =>
                sendTx(
                  () => writeContract.markFailed(c.id),
                  "Campaign closed — refunds are now open."
                )
              }
            >
              Close expired campaign & enable refunds
            </button>
          )}

          {hasSigner && isCreator && c.isActive && !expired && (
            <button
              className="btn btn-red"
              disabled={busy}
              onClick={() =>
                sendTx(
                  () => writeContract.cancel(c.id),
                  "Campaign cancelled. Supporters can claim refunds."
                )
              }
            >
              Cancel campaign
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Campaign Card (List Item) ────────────────────────────────────────────────
function CampaignCard({
  c,
  symbol,
  gasNote,
  account,
  hasSigner,
  readContract,
  writeContract,
  onOpen,
  onRefresh,
  onToast,
  onNeedWallet,
}) {
  const [amount, setAmount] = useState("0.1");
  const [supporterCount, setSupporterCount] = useState(0);
  const [myContrib, setMyContrib] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tLeft, setTLeft] = useState(() =>
    Math.max(0, Math.floor(c.deadline - Date.now() / 1000))
  );

  useEffect(() => {
    setTLeft(Math.max(0, Math.floor(c.deadline - Date.now() / 1000)));
  }, [c.deadline]);

  useEffect(() => {
    if (!c.isActive) return;
    const iv = setInterval(() => setTLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(iv);
  }, [c.isActive]);

  useEffect(() => {
    const reader = writeContract || readContract;
    if (!reader) return;
    reader
      .getContributors(c.id)
      .then((addrs) => setSupporterCount(addrs.length))
      .catch(() => {});
    if (account) {
      reader
        .contributions(c.id, account)
        .then(setMyContrib)
        .catch(() => {});
    } else {
      setMyContrib(null);
    }
  }, [writeContract, readContract, c.id, c.raisedWei, c.status, account]);

  const isCreator =
    Boolean(account) && account.toLowerCase() === c.creator.toLowerCase();
  const expired = tLeft === 0;
  const days = Math.floor(tLeft / 86400);
  const hours = Math.floor((tLeft % 86400) / 3600);
  const mins = Math.floor((tLeft % 3600) / 60);
  const timeText =
    days > 0
      ? `${days}d ${hours}h left`
      : hours > 0
      ? `${hours}h ${mins}m left`
      : `${mins}m left`;

  const badge = STATUS_BADGE[c.status] || STATUS_BADGE.Active;

  const sendTx = async (fn, successMsg) => {
    if (!writeContract || !hasSigner) {
      onNeedWallet();
      return;
    }
    setBusy(true);
    try {
      const tx = await fn();
      onToast("Sending transaction...", "info", tx.hash);
      await tx.wait();
      onToast(successMsg, "success", tx.hash);
      await onRefresh();
    } catch (e) {
      onToast(extractErrorMessage(e), "error");
    }
    setBusy(false);
  };

  const handleSendMoney = (e) => {
    e.preventDefault();
    if (!hasSigner) {
      onNeedWallet();
      return;
    }
    const val = Number(amount);
    if (!amount || Number.isNaN(val) || val <= 0) {
      onToast(`Enter an amount greater than 0 ${symbol}.`, "error");
      return;
    }
    sendTx(
      () => writeContract.contribute(c.id, { value: ethers.parseEther(String(amount)) }),
      `Sent ${amount} ${symbol} to "${c.title}"`
    );
  };

  return (
    <article className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <button
            type="button"
            onClick={() => onOpen(c.id)}
            style={{
              background: "none",
              border: "none",
              padding: 0,
              textAlign: "left",
              color: "#fafafa",
              fontSize: "1.06rem",
              fontWeight: 600,
              lineHeight: 1.35,
              cursor: "pointer",
            }}
          >
            {c.title}
          </button>
          <span
            style={{
              background: badge.bg,
              color: badge.color,
              fontSize: "0.72rem",
              fontWeight: 600,
              padding: "3px 9px",
              borderRadius: 999,
              whiteSpace: "nowrap",
            }}
          >
            {badge.label}
          </span>
        </div>

        <div style={{ fontSize: "0.76rem", color: "#71717a", marginTop: 4 }}>
          by <span className="mono">{shortAddr(c.creator)}</span>
          {isCreator && <span style={{ color: "#e4e4e7" }}> (you)</span>}
        </div>
      </div>

      {c.description && (
        <p style={{ margin: 0, fontSize: "0.86rem", color: "#a1a1aa", lineHeight: 1.55 }}>
          {c.description.length > 135 ? `${c.description.slice(0, 135)}...` : c.description}
        </p>
      )}

      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 7 }}>
          <div>
            <span className="mono" style={{ fontSize: "1.05rem", fontWeight: 600, color: "#ffffff" }}>
              {c.raisedFmt} {symbol}
            </span>
            <span style={{ fontSize: "0.8rem", color: "#71717a", marginLeft: 6 }}>
              raised of {c.goalFmt} {symbol}
            </span>
          </div>
          <span className="mono" style={{ fontSize: "0.78rem", color: "#a1a1aa" }}>
            {c.pct}%
          </span>
        </div>

        <div style={{ height: 6, background: "#1c1c20", borderRadius: 99, overflow: "hidden" }}>
          <div
            style={{
              height: "100%",
              width: `${c.pct}%`,
              background: c.isSuccess ? "#22c55e" : c.isFailed || c.isCancelled ? "#71717a" : "#ffffff",
              borderRadius: 99,
              transition: "width 0.35s ease",
            }}
          />
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: "0.75rem",
            color: "#71717a",
            marginTop: 7,
          }}
        >
          <span>
            {supporterCount} {supporterCount === 1 ? "supporter" : "supporters"}
          </span>
          {c.isActive && !expired && <span>{timeText}</span>}
          {c.isActive && expired && <span style={{ color: "#fbbf24" }}>Deadline passed</span>}
          {!c.isActive && <span>Ended {new Date(c.deadline * 1000).toLocaleDateString()}</span>}
        </div>
      </div>

      {c.isActive && !expired && (
        <div
          style={{
            background: "#111113",
            border: "1px solid #232327",
            borderRadius: 10,
            padding: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span style={{ fontSize: "0.78rem", color: "#d4d4d8", fontWeight: 500 }}>
              Send funds ({symbol})
            </span>
            <div style={{ display: "flex", gap: 4 }}>
              {["0.05", "0.1", "0.5", "1"].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setAmount(p)}
                  className="mono"
                  style={{
                    background: amount === p ? "#27272a" : "transparent",
                    border: "1px solid #27272a",
                    color: amount === p ? "#ffffff" : "#a1a1aa",
                    borderRadius: 6,
                    padding: "2px 7px",
                    fontSize: "0.7rem",
                    cursor: "pointer",
                  }}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              className="field-input mono"
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSendMoney(e);
              }}
              min="0.001"
              step="0.001"
              placeholder="0.1"
              style={{ width: "auto", flex: 1, minWidth: 0, padding: "7px 10px", background: "#09090b" }}
            />
            <button
              type="button"
              onClick={handleSendMoney}
              className="btn btn-white"
              disabled={busy}
              style={{ flexShrink: 0 }}
            >
              {busy ? "Sending..." : hasSigner ? "Send" : "Connect & Send"}
            </button>
          </div>
          <div style={{ fontSize: "0.71rem", color: "#71717a", marginTop: 6 }}>
            {gasNote}
          </div>
        </div>
      )}

      {myContrib !== null && myContrib > 0n && (
        <div style={{ fontSize: "0.78rem", color: "#a1a1aa" }}>
          You contributed{" "}
          <strong className="mono" style={{ color: "#ffffff" }}>
            {fmtEth(myContrib)} {symbol}
          </strong>
        </div>
      )}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderTop: "1px solid #1c1c20",
          paddingTop: 10,
          marginTop: "auto",
        }}
      >
        <button
          type="button"
          onClick={() => onOpen(c.id)}
          style={{
            background: "none",
            border: "none",
            padding: 0,
            color: "#e4e4e7",
            fontSize: "0.78rem",
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          View campaign details →
        </button>

        {hasSigner && isCreator && c.isSuccess && !c.withdrawn && (
          <button
            type="button"
            className="btn btn-green btn-sm"
            disabled={busy}
            onClick={() =>
              sendTx(
                () => writeContract.withdraw(c.id),
                `Withdrew ${c.raisedFmt} ${symbol}`
              )
            }
          >
            Withdraw {c.raisedFmt} {symbol}
          </button>
        )}

        {hasSigner && (c.isFailed || c.isCancelled) && myContrib !== null && myContrib > 0n && (
          <button
            type="button"
            className="btn btn-amber btn-sm"
            disabled={busy}
            onClick={() =>
              sendTx(
                () => writeContract.claimRefund(c.id),
                `Refunded ${fmtEth(myContrib)} ${symbol}`
              )
            }
          >
            Claim refund
          </button>
        )}
      </div>
    </article>
  );
}

// ─── Main App ─────────────────────────────────────────────────────────────────
export default function App() {
  const [selectedChainId, setSelectedChainId] = useState(31337);
  const [contractAddr, setContractAddr] = useState(() => getSavedAddress(31337));
  const [customAddrInput, setCustomAddrInput] = useState("");
  const [account, setAccount] = useState(null);
  const [balance, setBalance] = useState(null);
  const [walletMode, setWalletMode] = useState(null);
  const [readContract, setReadContract] = useState(null);
  const [writeContract, setWriteContract] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [activeId, setActiveId] = useState(() => {
    const m = window.location.hash.match(/^#campaign-(\d+)$/);
    return m ? Number(m[1]) : null;
  });
  const [showChainInfo, setShowChainInfo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [rpcError, setRpcError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [showWalletModal, setShowWalletModal] = useState(false);
  const [localAccounts, setLocalAccounts] = useState([]);
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const readerRef = useRef(null);

  const chain = SUPPORTED_CHAINS[selectedChainId] || SUPPORTED_CHAINS[31337];

  const openCampaign = (id) => {
    setActiveId(id);
    window.location.hash = `campaign-${id}`;
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const closeCampaign = () => {
    setActiveId(null);
    if (window.location.hash) {
      history.pushState("", document.title, window.location.pathname + window.location.search);
    }
  };

  useEffect(() => {
    const onHash = () => {
      const m = window.location.hash.match(/^#campaign-(\d+)$/);
      setActiveId(m ? Number(m[1]) : null);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const showToast = useCallback((msg, type = "info", txHash = null) => {
    setToast({ msg, type, txHash });
  }, []);

  const loadCampaigns = useCallback(async (ctOverride) => {
    const ct = ctOverride || readerRef.current;
    if (!ct) {
      setCampaigns([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const raw = await ct.getAllCampaigns();
      setCampaigns(raw.map((r, i) => parseCampaign(r, i)).reverse());
      setRpcError(null);
    } catch (e) {
      console.error(e);
      setCampaigns([]);
      setRpcError("Could not read campaigns from this network.");
    }
    setLoading(false);
  }, []);

  const refreshBalance = useCallback(async (prov, addr) => {
    if (!prov || !addr) return;
    try {
      const bal = await prov.getBalance(addr);
      setBalance(fmtEth(bal, 3));
    } catch {
      setBalance(null);
    }
  }, []);

  useEffect(() => {
    if (walletMode === "metamask") return;
    let active = true;
    async function initRead() {
      const addr = getSavedAddress(selectedChainId);
      setContractAddr(addr);
      if (!addr || !ethers.isAddress(addr)) {
        readerRef.current = null;
        setReadContract(null);
        setCampaigns([]);
        setRpcError(`No Block Raise contract deployed/saved on ${chain.name} yet.`);
        setLoading(false);
        return;
      }
      try {
        const prov = new ethers.JsonRpcProvider(chain.rpcUrl);
        const code = await prov.getCode(addr);
        if (!active) return;
        if (code === "0x") {
          readerRef.current = null;
          setReadContract(null);
          setCampaigns([]);
          setRpcError(`Contract not found at ${shortAddr(addr)} on ${chain.name}.`);
          setLoading(false);
          return;
        }
        const ct = new ethers.Contract(addr, ABI, prov);
        readerRef.current = ct;
        setReadContract(ct);
        await loadCampaigns(ct);
      } catch {
        if (!active) return;
        setRpcError(`Could not reach ${chain.name} RPC.`);
        setLoading(false);
      }
    }
    initRead();
    return () => {
      active = false;
    };
  }, [selectedChainId, chain.name, chain.rpcUrl, walletMode, loadCampaigns]);

  const fetchLocalAccounts = useCallback(async () => {
    try {
      const prov = new ethers.JsonRpcProvider(LOCAL_RPC_URL);
      const list = [];
      for (let i = 0; i < 4; i++) {
        const s = await prov.getSigner(i);
        const addr = await s.getAddress();
        const bal = await prov.getBalance(addr);
        list.push({ index: i, address: addr, balance: fmtEth(bal, 2) });
      }
      setLocalAccounts(list);
    } catch {
      setLocalAccounts([]);
    }
  }, []);

  const openWalletPicker = async () => {
    await fetchLocalAccounts();
    setShowWalletModal(true);
  };

  const connectMetaMask = useCallback(async () => {
    if (!window.ethereum) {
      showToast("MetaMask not found. Pick a local test user instead.", "error");
      return;
    }
    try {
      const prov = new ethers.BrowserProvider(window.ethereum);
      const sign = await prov.getSigner();
      const net = await prov.getNetwork();
      const acct = await sign.getAddress();
      const netNum = Number(net.chainId);

      setWalletMode("metamask");
      setAccount(acct);
      setShowWalletModal(false);
      await refreshBalance(prov, acct);

      if (SUPPORTED_CHAINS[netNum]) {
        setSelectedChainId(netNum);
        const addr = getSavedAddress(netNum);
        setContractAddr(addr);
        if (addr && ethers.isAddress(addr)) {
          const ct = new ethers.Contract(addr, ABI, sign);
          setWriteContract(ct);
          readerRef.current = ct;
          setReadContract(ct);
          await loadCampaigns(ct);
        } else {
          setWriteContract(null);
          setRpcError(
            `Paste your Block Raise contract address for ${SUPPORTED_CHAINS[netNum].name}.`
          );
        }
      } else {
        setWriteContract(null);
        showToast("Switch wallet to Polygon, Base, or Localhost.", "error");
      }
      showToast(`Connected ${shortAddr(acct)}`, "success");
    } catch (e) {
      showToast(extractErrorMessage(e), "error");
    }
  }, [loadCampaigns, refreshBalance, showToast]);

  const selectLocalAccount = async (idx) => {
    try {
      const addr = getSavedAddress(31337);
      const prov = new ethers.JsonRpcProvider(LOCAL_RPC_URL);
      const signer = await prov.getSigner(idx);
      const acct = await signer.getAddress();
      const ct = new ethers.Contract(addr, ABI, signer);

      setSelectedChainId(31337);
      setContractAddr(addr);
      setWalletMode("local");
      setAccount(acct);
      setWriteContract(ct);
      readerRef.current = ct;
      setReadContract(ct);
      setShowWalletModal(false);
      await refreshBalance(prov, acct);
      await loadCampaigns(ct);
      showToast(`Signed in as Test User #${idx + 1}`, "success");
    } catch (e) {
      showToast(extractErrorMessage(e), "error");
    }
  };

  const handleChainSelect = async (newChainId) => {
    const idNum = Number(newChainId);
    setSelectedChainId(idNum);
    setActiveId(null);
    const cfg = SUPPORTED_CHAINS[idNum];
    if (!cfg) return;

    if (walletMode === "metamask" && window.ethereum) {
      try {
        await window.ethereum.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: cfg.chainIdHex }],
        });
        await connectMetaMask();
      } catch (err) {
        if (err?.code === 4902) {
          try {
            await window.ethereum.request({
              method: "wallet_addEthereumChain",
              params: [
                {
                  chainId: cfg.chainIdHex,
                  chainName: cfg.name,
                  rpcUrls: [cfg.rpcUrl],
                  nativeCurrency: cfg.nativeCurrency,
                },
              ],
            });
            await connectMetaMask();
          } catch (addErr) {
            showToast(extractErrorMessage(addErr), "error");
          }
        } else {
          showToast(extractErrorMessage(err), "error");
        }
      }
    } else if (walletMode === "local" && idNum !== 31337) {
      setAccount(null);
      setBalance(null);
      setWalletMode(null);
      setWriteContract(null);
      showToast(`Switched to ${cfg.name}. Connect MetaMask to transact.`, "info");
    }
  };

  const disconnect = () => {
    setAccount(null);
    setBalance(null);
    setWalletMode(null);
    setWriteContract(null);
  };

  const handleSaveCustomAddress = (e) => {
    e.preventDefault();
    if (!ethers.isAddress(customAddrInput.trim())) {
      showToast("Enter a valid 0x contract address.", "error");
      return;
    }
    saveChainAddress(selectedChainId, customAddrInput.trim());
    setContractAddr(customAddrInput.trim());
    setCustomAddrInput("");
    if (walletMode === "metamask") connectMetaMask();
  };

  useEffect(() => {
    const eth = window.ethereum;
    if (!eth || !eth.on) return;
    const onChain = () => window.location.reload();
    const onAccounts = (accts) => {
      if (walletMode === "metamask") {
        if (accts && accts[0]) connectMetaMask();
        else disconnect();
      }
    };
    eth.on("chainChanged", onChain);
    eth.on("accountsChanged", onAccounts);
    return () => {
      eth.removeListener?.("chainChanged", onChain);
      eth.removeListener?.("accountsChanged", onAccounts);
    };
  }, [walletMode, connectMetaMask]);

  const handleCreate = async ({ title, description, goalAmount, deadlineDate }) => {
    if (!writeContract) return { success: false, error: "Connect a wallet first." };
    setBusy(true);
    try {
      const tx = await writeContract.createCampaign(
        title,
        description,
        ethers.parseEther(goalAmount),
        Math.floor(deadlineDate.getTime() / 1000)
      );
      showToast("Creating campaign...", "info", tx.hash);
      await tx.wait();
      showToast("Campaign created!", "success", tx.hash);
      await loadCampaigns();
      if (account && writeContract?.runner?.provider) {
        await refreshBalance(writeContract.runner.provider, account);
      }
      setBusy(false);
      return { success: true };
    } catch (e) {
      setBusy(false);
      return { success: false, error: extractErrorMessage(e) };
    }
  };

  const handleRefreshAll = async () => {
    await loadCampaigns();
    if (account && writeContract?.runner?.provider) {
      await refreshBalance(writeContract.runner.provider, account);
    }
  };

  const totalRaisedWei = campaigns.reduce((acc, c) => acc + c.raisedWei, 0n);

  const displayed = campaigns
    .filter((c) => {
      if (filter === "All") return true;
      if (filter === "Closed") return c.isFailed || c.isCancelled;
      return c.status === filter;
    })
    .filter(
      (c) =>
        !search ||
        c.title.toLowerCase().includes(search.toLowerCase()) ||
        c.description.toLowerCase().includes(search.toLowerCase())
    );

  const selectedCampaign =
    activeId !== null ? campaigns.find((c) => c.id === activeId) : null;

  return (
    <div className="dot-canvas">
      {/* ── Top Bar ── */}
      <header
        style={{
          borderBottom: "1px solid #1e1e22",
          background: "rgba(0, 0, 0, 0.85)",
          backdropFilter: "blur(10px)",
          position: "sticky",
          top: 0,
          zIndex: 200,
        }}
      >
        <div
          style={{
            maxWidth: 1060,
            margin: "0 auto",
            padding: "13px 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <button
              onClick={closeCampaign}
              style={{
                background: "none",
                border: "none",
                padding: 0,
                color: "#ffffff",
                fontWeight: 700,
                fontSize: "1.1rem",
                letterSpacing: "-0.02em",
                cursor: "pointer",
              }}
            >
              Block Raise
            </button>
            {contractAddr && ethers.isAddress(contractAddr) && (
              <span className="mono" style={{ fontSize: "0.72rem", color: "#71717a" }}>
                {shortAddr(contractAddr)}
              </span>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <select
              value={selectedChainId}
              onChange={(e) => handleChainSelect(e.target.value)}
              aria-label="Select blockchain network"
              style={{
                background: "#111113",
                border: "1px solid #232327",
                color: "#e4e4e7",
                borderRadius: 8,
                padding: "7px 10px",
                fontSize: "0.8rem",
                cursor: "pointer",
                outline: "none",
              }}
            >
              <option value={31337}>Localhost (Free test)</option>
              <option value={137}>Polygon · Low gas (~$0.001)</option>
              <option value={8453}>Base L2 · Low gas (~$0.001)</option>
              <option value={80002}>Polygon Amoy Testnet</option>
              <option value={84532}>Base Sepolia Testnet</option>
              <option value={11155111}>Ethereum Sepolia</option>
            </select>

            {account ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "6px 10px",
                  borderRadius: 8,
                  background: "#111113",
                  border: "1px solid #232327",
                  fontSize: "0.8rem",
                }}
              >
                <span className="mono" style={{ color: "#4ade80" }}>
                  {balance !== null ? `${balance} ${chain.symbol}` : ""}
                </span>
                <span className="mono" style={{ color: "#e4e4e7" }}>
                  {shortAddr(account)}
                </span>
                {walletMode === "local" && (
                  <button
                    onClick={openWalletPicker}
                    style={{
                      background: "#1f1f24",
                      border: "1px solid #303038",
                      color: "#d4d4d8",
                      borderRadius: 5,
                      padding: "2px 6px",
                      fontSize: "0.7rem",
                      cursor: "pointer",
                    }}
                  >
                    Switch
                  </button>
                )}
                <button
                  onClick={disconnect}
                  title="Disconnect"
                  style={{
                    background: "none",
                    border: "none",
                    color: "#71717a",
                    cursor: "pointer",
                    padding: "0 2px",
                  }}
                >
                  ×
                </button>
              </div>
            ) : (
              <button className="btn btn-outline" onClick={openWalletPicker}>
                Connect Wallet
              </button>
            )}

            <button
              className="btn btn-white"
              onClick={() => (writeContract ? setShowNew(true) : openWalletPicker())}
              disabled={busy}
            >
              + Start Campaign
            </button>
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 1060, margin: "0 auto", padding: "32px 20px 72px" }}>
        {selectedCampaign ? (
          <CampaignDetail
            c={selectedCampaign}
            chain={chain}
            contractAddr={contractAddr}
            account={account}
            hasSigner={Boolean(writeContract)}
            readContract={readContract}
            writeContract={writeContract}
            onBack={closeCampaign}
            onRefresh={handleRefreshAll}
            onToast={showToast}
            onNeedWallet={openWalletPicker}
          />
        ) : (
          <>
            {/* ── Intro & Active Chain Explanation ── */}
            <section style={{ marginBottom: 24 }}>
              <h1
                style={{
                  margin: "0 0 8px",
                  fontSize: "clamp(1.6rem, 3vw, 2.2rem)",
                  fontWeight: 700,
                  letterSpacing: "-0.025em",
                  color: "#ffffff",
                }}
              >
                Back projects directly.
              </h1>
              <p
                style={{
                  margin: "0 0 14px",
                  color: "#a1a1aa",
                  fontSize: "0.94rem",
                  maxWidth: 640,
                  lineHeight: 1.55,
                }}
              >
                Start a campaign and let supporters send funds straight to the contract. Click any campaign to inspect full details, or send funds directly below.
              </p>

              {/* Which chain we use & why */}
              <div
                className="card"
                style={{
                  padding: "12px 16px",
                  background: "#09090b",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ fontSize: "0.82rem", color: "#d4d4d8", lineHeight: 1.45 }}>
                  <span style={{ color: "#4ade80", marginRight: 7 }}>●</span>
                  <strong>Active Chain: {chain.name}</strong>{" "}
                  <span style={{ color: "#71717a" }}>({chain.typeLabel} · {chain.gasNote})</span>
                  <span style={{ color: "#a1a1aa" }}> — {chain.why}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowChainInfo((v) => !v)}
                  style={{
                    background: "none",
                    border: "1px solid #27272a",
                    color: "#d4d4d8",
                    borderRadius: 6,
                    padding: "4px 10px",
                    fontSize: "0.75rem",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {showChainInfo ? "Hide chain comparison" : "Compare chains"}
                </button>
              </div>

              {showChainInfo && (
                <div
                  className="card"
                  style={{
                    marginTop: 10,
                    padding: 16,
                    background: "#09090b",
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: 12,
                  }}
                >
                  {[31337, 137, 8453, 11155111].map((id) => {
                    const item = SUPPORTED_CHAINS[id];
                    const isCurrent = item.id === selectedChainId;
                    return (
                      <div
                        key={id}
                        style={{
                          padding: 12,
                          borderRadius: 8,
                          background: "#111113",
                          border: isCurrent ? "1px solid #52525b" : "1px solid #232327",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: "0.84rem", fontWeight: 600, color: "#fff" }}>
                            {item.name}
                          </div>
                          <div style={{ fontSize: "0.73rem", color: "#4ade80", margin: "2px 0 6px" }}>
                            {item.gasNote}
                          </div>
                          <div style={{ fontSize: "0.76rem", color: "#a1a1aa", lineHeight: 1.45 }}>
                            {item.why}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleChainSelect(item.id)}
                          className="btn btn-outline btn-sm"
                          disabled={isCurrent}
                        >
                          {isCurrent ? "Current network" : `Switch to ${item.shortName}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="mono" style={{ fontSize: "0.77rem", color: "#71717a", marginTop: 12 }}>
                {campaigns.length} {campaigns.length === 1 ? "campaign" : "campaigns"} ·{" "}
                {fmtEth(totalRaisedWei, 2)} {chain.symbol} raised
              </div>
            </section>

            {/* ── Filter & Search ── */}
            <section
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                marginBottom: 22,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[
                  ["All", "All"],
                  ["Active", "Active"],
                  ["Successful", "Funded"],
                  ["Closed", "Closed"],
                ].map(([val, lbl]) => {
                  const active = filter === val;
                  return (
                    <button
                      key={val}
                      onClick={() => setFilter(val)}
                      style={{
                        padding: "6px 13px",
                        borderRadius: 8,
                        fontSize: "0.8rem",
                        fontWeight: 500,
                        cursor: "pointer",
                        background: active ? "#ffffff" : "#111113",
                        color: active ? "#09090b" : "#a1a1aa",
                        border: active ? "1px solid #ffffff" : "1px solid #232327",
                      }}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>

              <input
                className="field-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search campaigns..."
                style={{ width: 220, padding: "7px 12px" }}
              />
            </section>

            {/* ── Campaigns Grid ── */}
            {rpcError && !campaigns.length ? (
              <div className="card" style={{ padding: 36, textAlign: "center" }}>
                <div style={{ fontWeight: 600, marginBottom: 8 }}>{rpcError}</div>
                <div style={{ fontSize: "0.84rem", color: "#a1a1aa", marginBottom: 18 }}>
                  If you deployed Block Raise on {chain.name}, paste its contract address below, or switch back to Localhost.
                </div>
                <form
                  onSubmit={handleSaveCustomAddress}
                  style={{ display: "flex", gap: 8, maxWidth: 440, margin: "0 auto 14px" }}
                >
                  <input
                    className="field-input mono"
                    value={customAddrInput}
                    onChange={(e) => setCustomAddrInput(e.target.value)}
                    placeholder="0x... deployed contract address"
                  />
                  <button type="submit" className="btn btn-white">
                    Load
                  </button>
                </form>
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => handleChainSelect(31337)}
                >
                  Use Localhost Testnet
                </button>
              </div>
            ) : loading ? (
              <div className="card" style={{ padding: 48, textAlign: "center", color: "#a1a1aa" }}>
                Loading campaigns...
              </div>
            ) : displayed.length === 0 ? (
              <div className="card" style={{ padding: 48, textAlign: "center", color: "#a1a1aa" }}>
                {search || filter !== "All"
                  ? "No campaigns match that filter."
                  : "No campaigns yet. Start the first one!"}
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(330px, 1fr))",
                  gap: 16,
                  alignItems: "start",
                }}
              >
                {displayed.map((c) => (
                  <CampaignCard
                    key={c.id}
                    c={c}
                    symbol={chain.symbol}
                    gasNote={chain.gasNote}
                    account={account}
                    hasSigner={Boolean(writeContract)}
                    readContract={readContract}
                    writeContract={writeContract}
                    onOpen={openCampaign}
                    onRefresh={handleRefreshAll}
                    onToast={showToast}
                    onNeedWallet={openWalletPicker}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {showNew && (
        <CreateModal
          chain={chain}
          onClose={() => setShowNew(false)}
          onSubmit={handleCreate}
          busy={busy}
        />
      )}

      {showWalletModal && (
        <WalletModal
          onConnectMetaMask={connectMetaMask}
          localAccounts={localAccounts}
          activeAddr={account}
          onSelectLocal={selectLocalAccount}
          onClose={() => setShowWalletModal(false)}
        />
      )}

      {toast && (
        <Toast
          msg={toast.msg}
          type={toast.type}
          txHash={toast.txHash}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}
