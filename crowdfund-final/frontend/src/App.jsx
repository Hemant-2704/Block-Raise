import { useState, useEffect, useCallback, useRef } from "react";
import { ethers } from "ethers";

// ─── Config ───────────────────────────────────────────────────────────────────
const CONTRACT_ADDRESS = import.meta.env.VITE_CONTRACT_ADDRESS;
const SEPOLIA_ID       = 11155111n;

const ABI = [
  // Write
  "function createCampaign(string title, string description, uint256 goal, uint256 deadline) returns (uint256)",
  "function contribute(uint256 id) payable",
  "function markFailed(uint256 id)",
  "function cancel(uint256 id)",
  "function withdraw(uint256 id)",
  "function claimRefund(uint256 id)",
  // Read
  "function getAllCampaigns() view returns (tuple(address creator,string title,string description,uint256 goal,uint256 deadline,uint256 raised,uint8 status,bool withdrawn)[])",
  "function contributions(uint256,address) view returns (uint256)",
  "function progressPct(uint256 id) view returns (uint256)",
  "function timeLeft(uint256 id) view returns (uint256)",
  "function campaignCount() view returns (uint256)",
  "function owner() view returns (address)",
];

// ─── Helpers ─────────────────────────────────────────────────────────────────
const STATUS        = ["Active", "Successful", "Failed", "Cancelled"];
const fmtEth        = (wei) => parseFloat(ethers.formatEther(wei)).toFixed(4);
const shortAddr     = (a)   => `${a.slice(0,6)}…${a.slice(-4)}`;
const parseC        = (raw, i) => ({
  id:          i,
  creator:     raw.creator,
  title:       raw.title,
  description: raw.description,
  goalWei:     raw.goal,
  goalEth:     fmtEth(raw.goal),
  deadline:    Number(raw.deadline),
  raisedWei:   raw.raised,
  raisedEth:   fmtEth(raw.raised),
  status:      STATUS[Number(raw.status)],
  withdrawn:   raw.withdrawn,
  pct:         raw.goal > 0n ? Math.min(100, Number(raw.raised * 100n / raw.goal)) : 0,
  isActive:    Number(raw.status) === 0,
  isSuccess:   Number(raw.status) === 1,
  isFailed:    Number(raw.status) === 2,
  isCancelled: Number(raw.status) === 3,
});

// ─── Design tokens ────────────────────────────────────────────────────────────
const T = {
  bg:     "#07070e",
  card:   "rgba(255,255,255,0.028)",
  border: "rgba(255,255,255,0.07)",
  accent: "#6366f1",
  a2:     "#818cf8",
  green:  "#10b981",
  red:    "#ef4444",
  amber:  "#f59e0b",
  muted:  "#475569",
  text:   "#e2e8f0",
};

const STATUS_COLOR = {
  Active:     { bg:"rgba(99,102,241,0.12)",  text:"#818cf8" },
  Successful: { bg:"rgba(16,185,129,0.12)",  text:"#10b981" },
  Failed:     { bg:"rgba(239,68,68,0.12)",   text:"#ef4444" },
  Cancelled:  { bg:"rgba(100,116,139,0.12)", text:"#64748b" },
};

const BAR_COLOR = {
  Active:     "linear-gradient(90deg,#4f46e5,#818cf8)",
  Successful: "linear-gradient(90deg,#059669,#10b981)",
  Failed:     "linear-gradient(90deg,#dc2626,#ef4444)",
  Cancelled:  "linear-gradient(90deg,#475569,#64748b)",
};

// ─── Shared UI pieces ─────────────────────────────────────────────────────────
const Card = ({ children, style }) => (
  <div style={{ background:T.card, border:`1px solid ${T.border}`, borderRadius:16, padding:22, ...style }}>
    {children}
  </div>
);

const Btn = ({ children, onClick, variant="primary", disabled, sm, full, style }) => {
  const bg = {
    primary: "linear-gradient(135deg,#4f46e5,#6366f1)",
    green:   "linear-gradient(135deg,#059669,#10b981)",
    red:     "linear-gradient(135deg,#b91c1c,#ef4444)",
    amber:   "linear-gradient(135deg,#b45309,#f59e0b)",
    ghost:   "rgba(255,255,255,0.06)",
  }[variant] || "linear-gradient(135deg,#4f46e5,#6366f1)";

  return (
    <button onClick={onClick} disabled={disabled} style={{
      padding:   sm ? "6px 14px" : "11px 20px",
      border:    "none", borderRadius: 10,
      background: bg, color: "white",
      fontWeight: 700, fontSize: sm ? "0.77rem" : "0.87rem",
      cursor:    disabled ? "not-allowed" : "pointer",
      opacity:   disabled ? 0.4 : 1,
      width:     full ? "100%" : "auto",
      transition: "all 0.15s",
      ...style,
    }}>{children}</button>
  );
};

const StatusPill = ({ status }) => {
  const s = STATUS_COLOR[status] || STATUS_COLOR.Active;
  return (
    <span style={{ background:s.bg, color:s.text, padding:"3px 10px", borderRadius:20, fontSize:"0.7rem", fontWeight:700, whiteSpace:"nowrap" }}>
      {status}
    </span>
  );
};

const ProgressBar = ({ pct, status }) => (
  <div style={{ height:6, background:"rgba(255,255,255,0.06)", borderRadius:3, overflow:"hidden" }}>
    <div style={{ height:"100%", width:`${pct}%`, background:BAR_COLOR[status]||BAR_COLOR.Active, borderRadius:3, transition:"width 0.5s ease" }} />
  </div>
);

const Field = ({ label, children }) => (
  <div style={{ marginBottom:14 }}>
    <label style={{ display:"block", fontSize:"0.75rem", color:T.muted, fontWeight:600, marginBottom:6 }}>{label}</label>
    {children}
  </div>
);

const TextInput = ({ value, onChange, placeholder, type="text", min, max, step }) => (
  <input type={type} value={value} onChange={e=>onChange(e.target.value)}
    placeholder={placeholder} min={min} max={max} step={step}
    style={{ width:"100%", padding:"10px 13px", background:"rgba(255,255,255,0.04)", border:`1px solid ${T.border}`, borderRadius:10, color:T.text, fontSize:"0.88rem", outline:"none", boxSizing:"border-box" }} />
);

function Toast({ msg, type, onClose }) {
  useEffect(() => { const t = setTimeout(onClose, 5000); return () => clearTimeout(t); }, [onClose]);
  const col = { success:T.green, error:T.red, info:T.a2 }[type] || T.a2;
  return (
    <div onClick={onClose} style={{
      position:"fixed", bottom:24, right:24, zIndex:9999,
      padding:"12px 18px", borderRadius:12, maxWidth:370,
      background:`rgba(${type==="success"?"16,185,129":type==="error"?"239,68,68":"99,102,241"},0.12)`,
      border:`1px solid ${col}30`, color:col,
      fontWeight:600, fontSize:"0.85rem", cursor:"pointer",
      animation:"fadeUp 0.2s ease",
    }}>
      {msg}
    </div>
  );
}

// ─── Create Campaign Modal ────────────────────────────────────────────────────
function CreateModal({ onClose, onSubmit, busy }) {
  const [title, setTitle] = useState("");
  const [desc,  setDesc]  = useState("");
  const [goal,  setGoal]  = useState("");
  const [date,  setDate]  = useState("");
  const [err,   setErr]   = useState("");

  const minDt = new Date(Date.now() + 3_600_000).toISOString().slice(0,16);
  const maxDt = new Date(Date.now() + 364 * 86_400_000).toISOString().slice(0,16);

  const submit = async () => {
    if (!title.trim())                { setErr("Title is required"); return; }
    if (!goal || Number(goal) <= 0)   { setErr("Enter a valid ETH goal"); return; }
    if (!date)                        { setErr("Deadline is required"); return; }
    if (new Date(date) <= new Date()) { setErr("Deadline must be in the future"); return; }
    setErr("");
    const res = await onSubmit({ title:title.trim(), description:desc.trim(), goalEth:goal, deadlineDate:new Date(date) });
    if (res?.success) onClose();
    else if (res?.error) setErr(res.error);
  };

  return (
    <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.78)", backdropFilter:"blur(8px)", zIndex:500, display:"flex", alignItems:"center", justifyContent:"center", padding:20 }}>
      <Card style={{ width:"100%", maxWidth:480, maxHeight:"92vh", overflowY:"auto" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:22 }}>
          <span style={{ fontWeight:900, fontSize:"1.1rem" }}>🚀 New Campaign</span>
          <button onClick={onClose} style={{ background:"none", border:"none", color:T.muted, cursor:"pointer", fontSize:"1.4rem", lineHeight:1 }}>×</button>
        </div>

        <Field label="Title *">
          <TextInput value={title} onChange={setTitle} placeholder="What are you raising for?" />
        </Field>
        <Field label="Description">
          <textarea value={desc} onChange={e=>setDesc(e.target.value)}
            placeholder="Tell contributors what this is about…" rows={3}
            style={{ width:"100%", padding:"10px 13px", background:"rgba(255,255,255,0.04)", border:`1px solid ${T.border}`, borderRadius:10, color:T.text, fontSize:"0.88rem", outline:"none", resize:"vertical", boxSizing:"border-box", fontFamily:"inherit" }} />
        </Field>
        <Field label="Funding Goal (ETH) *">
          <TextInput type="number" value={goal} onChange={setGoal} placeholder="e.g. 2.5" min="0.001" step="0.001" />
        </Field>
        <Field label="Deadline *">
          <TextInput type="datetime-local" value={date} onChange={setDate} min={minDt} max={maxDt} />
        </Field>

        {err && (
          <div style={{ color:T.red, background:"rgba(239,68,68,0.08)", border:`1px solid ${T.red}20`, borderRadius:9, padding:"9px 12px", fontSize:"0.8rem", marginBottom:14 }}>
            ⚠️ {err}
          </div>
        )}

        <div style={{ display:"flex", gap:10 }}>
          <Btn variant="ghost" onClick={onClose} full>Cancel</Btn>
          <Btn onClick={submit} disabled={busy} full>{busy ? "Creating…" : "Launch Campaign 🚀"}</Btn>
        </div>
      </Card>
    </div>
  );
}

// ─── Campaign Card ────────────────────────────────────────────────────────────
function CampaignCard({ c, account, contract, onRefresh, onToast }) {
  const [expanded,  setExpanded]  = useState(false);
  const [ethAmt,    setEthAmt]    = useState("");
  const [myContrib, setMyContrib] = useState(null);
  const [busy,      setBusy]      = useState(false);
  const [tLeft,     setTLeft]     = useState(Math.max(0, c.deadline - Date.now()/1000));

  // Live countdown
  useEffect(() => {
    if (!c.isActive) return;
    const iv = setInterval(() => setTLeft(s => Math.max(0, s-1)), 1000);
    return () => clearInterval(iv);
  }, [c.isActive]);

  // Fetch my contribution when panel opens
  useEffect(() => {
    if (!expanded || !account || !contract) return;
    contract.contributions(c.id, account).then(setMyContrib).catch(()=>{});
  }, [expanded, account, contract, c.id]);

  const isCreator   = account?.toLowerCase() === c.creator?.toLowerCase();
  const expired     = tLeft === 0;
  const d           = Math.floor(tLeft / 86400);
  const h           = Math.floor((tLeft % 86400) / 3600);
  const m           = Math.floor((tLeft % 3600) / 60);
  const timeStr     = d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;

  const exec = async (fn, successMsg) => {
    setBusy(true);
    try {
      const tx = await fn();
      await tx.wait();
      onToast(`✅ ${successMsg}`, "success");
      onRefresh();
      setMyContrib(null); // refresh on next open
    } catch (e) {
      onToast(`❌ ${e?.reason || e?.shortMessage || "Transaction failed"}`, "error");
    }
    setBusy(false);
  };

  return (
    <Card>
      {/* Top row */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:10, marginBottom:6 }}>
        <div style={{ fontWeight:800, fontSize:"0.98rem", lineHeight:1.3, flex:1 }}>{c.title}</div>
        <StatusPill status={c.status} />
      </div>

      <div style={{ fontSize:"0.73rem", color:T.muted, marginBottom:10 }}>
        by {shortAddr(c.creator)}{isCreator && <span style={{ color:T.a2 }}> · you</span>}
      </div>

      {c.description && (
        <div style={{ color:"#94a3b8", fontSize:"0.8rem", lineHeight:1.55, marginBottom:14 }}>
          {c.description.length > 110 ? c.description.slice(0,110)+"…" : c.description}
        </div>
      )}

      {/* Progress */}
      <div style={{ marginBottom:10 }}>
        <div style={{ display:"flex", justifyContent:"space-between", fontSize:"0.77rem", color:T.muted, marginBottom:5 }}>
          <span><strong style={{ color:T.text }}>{c.raisedEth}</strong> ETH raised</span>
          <span>goal <strong style={{ color:T.text }}>{c.goalEth}</strong> ETH</span>
        </div>
        <ProgressBar pct={c.pct} status={c.status} />
        <div style={{ display:"flex", justifyContent:"space-between", fontSize:"0.71rem", color:T.muted, marginTop:4 }}>
          <span>{c.pct}%</span>
          {c.isActive && !expired && <span style={{ color: d < 1 ? T.red : T.muted }}>⏰ {timeStr} left</span>}
          {c.isActive && expired   && <span style={{ color:T.red }}>⌛ Expired</span>}
          {!c.isActive             && <span>📅 {new Date(c.deadline*1000).toLocaleDateString()}</span>}
        </div>
      </div>

      {/* Toggle */}
      <button onClick={() => setExpanded(e => !e)} style={{
        width:"100%", marginTop:6, background:"none",
        border:`1px solid ${T.border}`, borderRadius:9,
        color:T.muted, padding:"5px 0", cursor:"pointer", fontSize:"0.74rem",
        marginBottom: expanded ? 14 : 0,
      }}>
        {expanded ? "▲ close" : "▼ actions"}
      </button>

      {/* Actions */}
      {expanded && (
        <div style={{ borderTop:`1px solid ${T.border}`, paddingTop:14, display:"flex", flexDirection:"column", gap:10 }}>

          {/* ── Contribute ── */}
          {c.isActive && !expired && account && (
            <div>
              <div style={{ fontSize:"0.74rem", color:T.muted, fontWeight:600, marginBottom:6 }}>Contribute ETH (locked until deadline)</div>
              <div style={{ display:"flex", gap:8 }}>
                <input type="number" value={ethAmt} onChange={e=>setEthAmt(e.target.value)}
                  placeholder="0.1" min="0.001" step="0.001"
                  style={{ flex:1, padding:"8px 11px", background:"rgba(255,255,255,0.04)", border:`1px solid ${T.border}`, borderRadius:9, color:T.text, fontSize:"0.86rem", outline:"none" }}
                />
                <Btn sm variant="green" disabled={busy || !ethAmt}
                  onClick={() => exec(() => contract.contribute(c.id, { value: ethers.parseEther(ethAmt) }), `Contributed ${ethAmt} ETH!`)}>
                  Fund ⚡
                </Btn>
              </div>
            </div>
          )}

          {/* ── My contribution ── */}
          {myContrib !== null && myContrib > 0n && (
            <div style={{ padding:"9px 13px", borderRadius:10, background:"rgba(99,102,241,0.08)", border:`1px solid ${T.a2}20`, fontSize:"0.8rem" }}>
              Your contribution: <strong style={{ color:T.a2 }}>{fmtEth(myContrib)} ETH</strong>
              <div style={{ color:T.muted, fontSize:"0.72rem", marginTop:3 }}>
                {c.isActive ? "Locked until deadline" : c.isSuccess ? "Campaign succeeded 🎉" : "Refund available below ↓"}
              </div>
            </div>
          )}

          {/* ── Mark failed (anyone, after deadline) ── */}
          {c.isActive && expired && (
            <Btn sm variant="amber" disabled={busy}
              onClick={() => exec(() => contract.markFailed(c.id), "Campaign marked as failed — refunds now available")}>
              Mark as Failed
            </Btn>
          )}

          {/* ── Creator: cancel ── */}
          {isCreator && c.isActive && !expired && (
            <Btn sm variant="red" disabled={busy}
              onClick={() => exec(() => contract.cancel(c.id), "Campaign cancelled — refunds now available")}>
              Cancel Campaign
            </Btn>
          )}

          {/* ── Creator: withdraw on success ── */}
          {isCreator && c.isSuccess && !c.withdrawn && (
            <Btn sm variant="green" disabled={busy}
              onClick={() => exec(() => contract.withdraw(c.id), `Withdrew ${c.raisedEth} ETH!`)}>
              💰 Withdraw {c.raisedEth} ETH
            </Btn>
          )}
          {isCreator && c.withdrawn && (
            <div style={{ fontSize:"0.77rem", color:T.green }}>✅ Funds already withdrawn</div>
          )}

          {/* ── Claim refund ── */}
          {(c.isFailed || c.isCancelled) && myContrib !== null && myContrib > 0n && (
            <Btn sm variant="amber" disabled={busy}
              onClick={() => exec(() => contract.claimRefund(c.id), `Refunded ${fmtEth(myContrib)} ETH`)}>
              🔄 Claim Refund ({fmtEth(myContrib)} ETH)
            </Btn>
          )}
          {(c.isFailed || c.isCancelled) && myContrib !== null && myContrib === 0n && (
            <div style={{ fontSize:"0.77rem", color:T.muted }}>No contribution to refund.</div>
          )}

          {!account && (
            <div style={{ textAlign:"center", color:T.muted, fontSize:"0.8rem" }}>Connect MetaMask to interact</div>
          )}
        </div>
      )}
    </Card>
  );
}

// ─── App ─────────────────────────────────────────────────────────────────────
export default function App() {
  const [account,   setAccount]   = useState(null);
  const [chainOk,   setChainOk]   = useState(false);
  const [contract,  setContract]  = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [loading,   setLoading]   = useState(false);
  const [busy,      setBusy]      = useState(false);
  const [toast,     setToast]     = useState(null);
  const [showNew,   setShowNew]   = useState(false);
  const [filter,    setFilter]    = useState("All");
  const [search,    setSearch]    = useState(""); 
  const ctRef = useRef(null);

  const showToast = (msg, type="info") => setToast({ msg, type });

  // ── Connect wallet ─────────────────────────────────────────────────────
  const connect = async () => {
    if (!window.ethereum) { showToast("MetaMask not found!", "error"); return; }
    try {
      const prov = new ethers.BrowserProvider(window.ethereum);
      const sign = await prov.getSigner();
      const net  = await prov.getNetwork();
      const acct = await sign.getAddress();
      const ok   = net.chainId === SEPOLIA_ID;

      setAccount(acct);
      setChainOk(ok);
      if (!ok) { showToast("Please switch MetaMask to Sepolia", "error"); return; }

      const ct = new ethers.Contract(CONTRACT_ADDRESS, ABI, sign);
      setContract(ct);
      ctRef.current = ct;
      await load(ct);
    } catch (e) {
      showToast(e?.shortMessage || e?.message || "Connection failed", "error");
    }
  };

  // ── Load campaigns ─────────────────────────────────────────────────────
  const load = async (ct) => {
    const c = ct || ctRef.current;
    if (!c) return;
    setLoading(true);
    try {
      const raw = await c.getAllCampaigns();
      setCampaigns([...raw.map((r,i) => parseC(r,i))].reverse());
    } catch (e) { console.error(e); }
    setLoading(false);
  };

  // ── Create campaign ────────────────────────────────────────────────────
  const handleCreate = async ({ title, description, goalEth, deadlineDate }) => {
    if (!contract) return { success:false, error:"Not connected" };
    setBusy(true);
    try {
      const tx = await contract.createCampaign(
        title,
        description,
        ethers.parseEther(goalEth),
        Math.floor(deadlineDate.getTime() / 1000)
      );
      await tx.wait();
      showToast("🎉 Campaign launched!", "success");
      await load();
      setBusy(false);
      return { success: true };
    } catch (e) {
      setBusy(false);
      return { success:false, error: e?.reason || e?.shortMessage || "Failed to create" };
    }
  };

  // ── Handle wallet/chain events ─────────────────────────────────────────
  useEffect(() => {
    if (!window.ethereum) return;
    window.ethereum.on("chainChanged", () => window.location.reload());
    window.ethereum.on("accountsChanged", (a) => a[0] ? connect() : setAccount(null));
    return () => window.ethereum.removeAllListeners();
  }, []);

  // ── Derived data ───────────────────────────────────────────────────────
  const displayed = campaigns
    .filter(c => filter === "All" || c.status === filter)
    .filter(c => !search || c.title.toLowerCase().includes(search.toLowerCase()) || c.description.toLowerCase().includes(search.toLowerCase()));

  const stats = [
    ["Total",     campaigns.length,                            T.a2],
    ["Active",    campaigns.filter(c=>c.isActive).length,     T.accent],
    ["Funded ✓",  campaigns.filter(c=>c.isSuccess).length,    T.green],
    ["Failed",    campaigns.filter(c=>c.isFailed||c.isCancelled).length, T.red],
  ];

  return (
    <div style={{ minHeight:"100vh", background:T.bg, color:T.text, fontFamily:"'Inter',system-ui,sans-serif" }}>

      {/* ── Header ── */}
      <header style={{ display:"flex", alignItems:"center", justifyContent:"space-between",
        padding:"15px 32px", borderBottom:`1px solid ${T.border}`,
        background:"rgba(7,7,14,0.92)", backdropFilter:"blur(14px)",
        position:"sticky", top:0, zIndex:200 }}>
        <div style={{ fontWeight:900, fontSize:"1.25rem",
          background:"linear-gradient(135deg,#6366f1,#818cf8,#fbbf24)",
          WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent" }}>
          ⛓️ CrowdFund
        </div>
        <div style={{ display:"flex", gap:10, alignItems:"center" }}>
          {account && chainOk && (
            <Btn sm onClick={() => setShowNew(true)} disabled={busy}>
              + New Campaign
            </Btn>
          )}
          {account
            ? <span style={{ fontSize:"0.8rem", color:T.a2, background:"rgba(99,102,241,0.1)", border:`1px solid ${T.a2}25`, borderRadius:20, padding:"6px 13px" }}>
                {shortAddr(account)}
              </span>
            : <Btn onClick={connect}>🦊 Connect Wallet</Btn>
          }
        </div>
      </header>

      <main style={{ maxWidth:1060, margin:"0 auto", padding:"36px 18px" }}>

        {/* ── Hero ── */}
        <div style={{ textAlign:"center", marginBottom:44 }}>
          <h1 style={{ margin:"0 0 12px", fontSize:"2.5rem", fontWeight:900,
            background:"linear-gradient(135deg,#fff 0%,#818cf8 45%,#fbbf24 100%)",
            WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent" }}>
            Fund What Matters
          </h1>
          <p style={{ margin:0, color:T.muted, fontSize:"0.97rem" }}>
            All-or-nothing crowdfunding on Ethereum · goal not met = full refund, on-chain guaranteed
          </p>
        </div>

        {/* ── Stats ── */}
        {campaigns.length > 0 && (
          <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:12, marginBottom:28 }}>
            {stats.map(([label, val, color]) => (
              <Card key={label} style={{ textAlign:"center", padding:"14px 8px" }}>
                <div style={{ fontSize:"1.65rem", fontWeight:900, color }}>{val}</div>
                <div style={{ fontSize:"0.68rem", color:T.muted, marginTop:3 }}>{label}</div>
              </Card>
            ))}
          </div>
        )}

        {/* ── Filters ── */}
        {campaigns.length > 0 && (
          <div style={{ display:"flex", gap:8, marginBottom:20, flexWrap:"wrap", alignItems:"center" }}>
            {["All","Active","Successful","Failed","Cancelled"].map(f => (
              <button key={f} onClick={() => setFilter(f)} style={{
                padding:"5px 14px", borderRadius:20, cursor:"pointer", fontSize:"0.76rem", fontWeight:600,
                border:`1px solid ${filter===f ? T.accent : T.border}`,
                background: filter===f ? `${T.accent}18` : "transparent",
                color: filter===f ? T.a2 : T.muted,
              }}>{f}</button>
            ))}
            <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="🔍 Search…"
              style={{ marginLeft:"auto", padding:"5px 12px", background:"rgba(255,255,255,0.04)", border:`1px solid ${T.border}`, borderRadius:20, color:T.text, fontSize:"0.78rem", outline:"none", width:170 }} />
            <button onClick={() => load()} style={{ background:"none", border:`1px solid ${T.border}`, color:T.muted, borderRadius:9, padding:"5px 12px", cursor:"pointer", fontSize:"0.74rem" }}>
              🔄
            </button>
          </div>
        )}

        {/* ── Main content ── */}
        {!account ? (
          <Card style={{ textAlign:"center", padding:72 }}>
            <div style={{ fontSize:"3rem", marginBottom:16 }}>🔗</div>
            <div style={{ fontWeight:700, fontSize:"1.05rem", marginBottom:10 }}>Connect your wallet to get started</div>
            <div style={{ color:T.muted, fontSize:"0.87rem", marginBottom:24, maxWidth:380, margin:"0 auto 24px" }}>
              Browse active campaigns, contribute ETH, or launch your own fundraise.
            </div>
            <Btn onClick={connect}>🦊 Connect MetaMask</Btn>
          </Card>
        ) : !chainOk ? (
          <Card style={{ textAlign:"center", padding:72 }}>
            <div style={{ fontSize:"2rem", marginBottom:12 }}>⚠️</div>
            <div style={{ fontWeight:700, color:T.red, marginBottom:8 }}>Wrong Network</div>
            <div style={{ color:T.muted }}>Switch MetaMask to <strong>Sepolia testnet</strong> and reconnect.</div>
          </Card>
        ) : loading ? (
          <div style={{ textAlign:"center", padding:72, color:T.muted }}>Loading campaigns…</div>
        ) : displayed.length === 0 ? (
          <Card style={{ textAlign:"center", padding:72 }}>
            <div style={{ fontSize:"2.5rem", marginBottom:12 }}>🪣</div>
            <div style={{ color:T.muted, marginBottom:20 }}>
              {search || filter !== "All" ? "No campaigns match." : "No campaigns yet."}
            </div>
            {filter === "All" && !search && (
              <Btn onClick={() => setShowNew(true)}>🚀 Create the first one</Btn>
            )}
          </Card>
        ) : (
          <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(300px,1fr))", gap:16 }}>
            {displayed.map(c => (
              <CampaignCard key={c.id} c={c} account={account} contract={contract}
                onRefresh={load} onToast={showToast} />
            ))}
          </div>
        )}
      </main>

      {showNew && <CreateModal onClose={() => setShowNew(false)} onSubmit={handleCreate} busy={busy} />}
      {toast    && <Toast msg={toast.msg} type={toast.type} onClose={() => setToast(null)} />}

      <style>{`
        * { box-sizing:border-box; }
        body { margin:0; }
        @keyframes fadeUp { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:none; } }
        input:focus,textarea:focus { border-color:#6366f1 !important; box-shadow:0 0 0 3px rgba(99,102,241,0.14); }
        button:not(:disabled):hover { filter:brightness(1.1); }
      `}</style>
    </div>
  );
}
