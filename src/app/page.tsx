"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  CheckCircle2,
  Clock,
  IndianRupee,
  Languages,
  MapPin,
  MessageSquare,
  Moon,
  Package,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Sun,
  User,
  UserCheck,
  X,
} from "lucide-react";

interface ChatMessage {
  id: string;
  sender: "agent" | "customer" | "ops";
  text: string;
  timestamp: string;
}

interface TimelineEvent {
  id: string;
  type: string;
  description: string;
  timestamp: string;
}

interface Conversation {
  id: string;
  awb: string;
  language: string;
  status: "active" | "resolved" | "rto" | "opted_out" | "escalated";
  humanTakeover: boolean;
  reminderSent: boolean;
  messages: ChatMessage[];
  timeline: TimelineEvent[];
  ndr: {
    brand: string;
    reason_code: string;
    cod_amount: number;
    customer: { name: string; phone: string };
    address: { line1: string; city: string; pincode: string };
  };
}

interface Metrics {
  contacted: number;
  resolved: number;
  rto: number;
  escalated: number;
  optedOut: number;
  rescuedPct: number;
  avgResolveSeconds: number;
  costPerRescuedInr: number;
}

const QUICK_REPLIES = [
  { label: "Tomorrow morning", text: "Tomorrow morning" },
  { label: "Kal shaam ko (Hinglish)", text: "Kal shaam ko bhej do" },
  { label: "Pay online (Prepaid)", text: "Send online payment link" },
  {
    label: "Fix address",
    text: "Flat 302, Shanti Apartments, Sector 21, near SBI ATM, 560038",
  },
  { label: "STOP (Opt-out)", text: "STOP" },
];

export default function OpsConsolePage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [metrics, setMetrics] = useState<Metrics>({
    contacted: 0,
    resolved: 0,
    rto: 0,
    escalated: 0,
    optedOut: 0,
    rescuedPct: 0,
    avgResolveSeconds: 0,
    costPerRescuedInr: 0,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [brandFilter, setBrandFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [tmsKey, setTmsKey] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [sending, setSending] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [replyMode, setReplyMode] = useState<"customer" | "ops">("customer");
  const [toast, setToast] = useState<string | null>(null);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [translateTarget, setTranslateTarget] = useState("en");
  const [darkMode, setDarkMode] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [creatingNdr, setCreatingNdr] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const fetchData = useCallback(async () => {
    const params = new URLSearchParams();
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (brandFilter !== "all") params.set("brand", brandFilter);
    const res = await fetch(`/api/conversations?${params.toString()}`);
    if (!res.ok) return;
    const data = await res.json();
    setConversations(data.conversations || []);
    setMetrics(data.metrics || {});
    if (!selectedId && data.conversations?.length > 0) {
      setSelectedId(data.conversations[0].id);
    }
  }, [statusFilter, brandFilter, selectedId]);

  useEffect(() => {
    fetchData();
    const timer = setInterval(fetchData, 4000);
    return () => clearInterval(timer);
  }, [fetchData]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.awb.toLowerCase().includes(q) ||
        c.ndr.customer.name.toLowerCase().includes(q) ||
        c.ndr.brand.toLowerCase().includes(q) ||
        c.ndr.address.city.toLowerCase().includes(q)
    );
  }, [conversations, searchQuery]);

  const selected =
    filteredConversations.find((c) => c.id === selectedId) ||
    conversations.find((c) => c.id === selectedId) ||
    null;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [selected?.messages.length, selectedId]);

  const handleSyncNdrs = async () => {
    if (!tmsKey.trim()) {
      showToast("Please enter your TMS Sandbox API Key first.");
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tms_api_key: tmsKey.trim() }),
      });
      const data = await res.json();
      await fetchData();
      if (!res.ok) {
        showToast(data.error || "Failed to sync NDRs.");
      } else {
        showToast(`Synced ${data.synced ?? 0} open NDRs from TMS.`);
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleSendMessage = async (overrideText?: string) => {
    const textToSend = (overrideText ?? replyText).trim();
    if (!selected || !textToSend || sending) return;
    setSending(true);
    if (!overrideText) setReplyText("");
    try {
      const res = await fetch(`/api/conversations/${selected.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: replyMode === "ops" ? "ops_message" : "simulate_customer",
          text: textToSend,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Failed to send message.");
      }
      await fetchData();
    } finally {
      setSending(false);
    }
  };

  const handleToggleTakeover = async () => {
    if (!selected) return;
    await fetch(`/api/conversations/${selected.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "toggle_takeover",
        humanTakeover: !selected.humanTakeover,
      }),
    });
    await fetchData();
    showToast(
      !selected.humanTakeover
        ? "Human takeover enabled — AI paused."
        : "Handed back to AI agent."
    );
  };

  const handleSendReminder = async () => {
    if (!selected) return;
    await fetch(`/api/conversations/${selected.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reminder" }),
    });
    await fetchData();
    showToast("1 reminder sent to customer.");
  };

  const handleLanguageChange = async (lang: string) => {
    if (!selected) return;
    await fetch(`/api/conversations/${selected.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set_language", language: lang }),
    });
    await fetchData();
    showToast(`Language switched to ${lang.toUpperCase()}.`);
  };

  const handleTranslate = async (msgId: string, text: string) => {
    if (translations[msgId]) {
      setTranslations((prev) => {
        const next = { ...prev };
        delete next[msgId];
        return next;
      });
      return;
    }
    const res = await fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, targetLang: translateTarget }),
    });
    if (res.ok) {
      const data = await res.json();
      setTranslations((prev) => ({ ...prev, [msgId]: data.translated }));
    }
  };

  const handleCreateTestNdr = async () => {
    if (!tmsKey.trim()) {
      showToast("Please enter your TMS Sandbox API Key first.");
      return;
    }
    setCreatingNdr(true);
    try {
      const res = await fetch("/api/sandbox-ndr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tms_api_key: tmsKey.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Failed to create test NDR.");
      } else {
        await fetchData();
        setSelectedId(data.id);
        showToast(`Created test NDR: ${data.awb}`);
      }
    } finally {
      setCreatingNdr(false);
    }
  };

  const analytics = useMemo(() => {
    const byReason: Record<string, number> = {};
    const byBrand: Record<string, { total: number; resolved: number }> = {};
    for (const c of conversations) {
      byReason[c.ndr.reason_code] = (byReason[c.ndr.reason_code] || 0) + 1;
      if (!byBrand[c.ndr.brand]) byBrand[c.ndr.brand] = { total: 0, resolved: 0 };
      byBrand[c.ndr.brand].total += 1;
      if (c.status === "resolved") byBrand[c.ndr.brand].resolved += 1;
    }
    return { byReason, byBrand };
  }, [conversations]);

  const brands = Array.from(new Set(conversations.map((c) => c.ndr.brand)));

  const statusBadge = (status: Conversation["status"]) => {
    const styles: Record<string, string> = {
      active: "bg-blue-50 text-blue-700 border-blue-200",
      resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
      rto: "bg-rose-50 text-rose-700 border-rose-200",
      opted_out: "bg-slate-100 text-slate-700 border-slate-200",
      escalated: "bg-amber-50 text-amber-700 border-amber-200",
    };
    return (
      <span
        className={`px-2 py-0.5 text-[11px] font-semibold rounded-full border capitalize ${styles[status] || styles.active
          }`}
      >
        {status.replace("_", " ")}
      </span>
    );
  };

  return (
    <div
      className={`min-h-screen flex flex-col ${
        darkMode ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900"
      }`}
    >
      {/* Analytics Modal */}
      {showAnalytics && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 font-bold text-base">
                <BarChart3 className="w-5 h-5 text-emerald-600" />
                NDR Analytics &amp; Brand Breakdown
              </div>
              <button
                onClick={() => setShowAnalytics(false)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                  NDRs by Reason
                </h3>
                <div className="space-y-2.5">
                  {Object.entries(analytics.byReason).map(([reason, count]) => {
                    const pct = Math.round(
                      (count / Math.max(1, conversations.length)) * 100
                    );
                    return (
                      <div key={reason}>
                        <div className="flex justify-between text-xs font-medium mb-1">
                          <span className="truncate">{reason}</span>
                          <span>
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  {Object.keys(analytics.byReason).length === 0 && (
                    <p className="text-xs text-slate-400">No data yet.</p>
                  )}
                </div>
              </div>
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                  Rescue Rate by Brand
                </h3>
                <div className="space-y-2">
                  {Object.entries(analytics.byBrand).map(([brand, stats]) => {
                    const pct = Math.round((stats.resolved / stats.total) * 100);
                    return (
                      <div
                        key={brand}
                        className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border border-slate-200"
                      >
                        <span className="font-semibold">{brand}</span>
                        <span className="text-slate-600">
                          {stats.resolved}/{stats.total} ({pct}%)
                        </span>
                      </div>
                    );
                  })}
                  {Object.keys(analytics.byBrand).length === 0 && (
                    <p className="text-xs text-slate-400">No data yet.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg border border-slate-700 animate-fade-in">
          {toast}
        </div>
      )}

      {/* Header */}
      <header className="bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center font-bold text-lg shadow-inner">
            D
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight">
                Dellivery NDR Rescue
              </h1>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Multilingual WhatsApp Agent &amp; Ops Console
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAnalytics(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium rounded-lg border border-slate-600 transition cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5 text-emerald-400" />
            Analytics
          </button>
          <button
            onClick={handleCreateTestNdr}
            disabled={creatingNdr}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium rounded-lg border border-slate-600 disabled:opacity-50 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-emerald-400" />
            {creatingNdr ? "Creating..." : "Test NDR"}
          </button>
          <button
            onClick={() => setDarkMode((d) => !d)}
            title="Toggle Dark Mode"
            className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg border border-slate-600 transition cursor-pointer"
          >
            {darkMode ? (
              <Sun className="w-4 h-4 text-amber-300" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>
          <input
            type="password"
            placeholder="Paste TMS Sandbox API Key..."
            value={tmsKey}
            onChange={(e) => setTmsKey(e.target.value)}
            className="px-3 py-1.5 text-sm bg-slate-800/80 border border-slate-600 text-white placeholder-slate-400 rounded-lg w-64 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          />
          <button
            onClick={handleSyncNdrs}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-semibold rounded-lg disabled:opacity-50 transition cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing..." : "Sync Open NDRs"}
          </button>
        </div>
      </header>

      {/* Metrics Bar */}
      <section className="grid grid-cols-2 md:grid-cols-5 gap-3 px-6 py-3 bg-white border-b border-slate-200">
        <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-slate-50 transition">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
            <MessageSquare className="w-3.5 h-3.5 text-slate-600" /> Contacted
          </div>
          <div className="text-2xl font-bold mt-1">{metrics.contacted}</div>
        </div>
        <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/40 hover:bg-emerald-50/70 transition">
          <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Resolved
          </div>
          <div className="text-2xl font-bold mt-1 text-emerald-700">
            {metrics.resolved}
          </div>
        </div>
        <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/40 hover:bg-blue-50/70 transition">
          <div className="flex items-center gap-1.5 text-xs text-blue-700 font-medium">
            <Activity className="w-3.5 h-3.5 text-blue-600" /> Rescued %
          </div>
          <div className="text-2xl font-bold mt-1 text-blue-700">
            {metrics.rescuedPct}%
          </div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-slate-50 transition">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
            <Clock className="w-3.5 h-3.5 text-slate-600" /> Avg Resolve
          </div>
          <div className="text-2xl font-bold mt-1">
            {metrics.avgResolveSeconds}s
          </div>
        </div>
        <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/40 hover:bg-amber-50/70 transition">
          <div className="flex items-center gap-1.5 text-xs text-amber-700 font-medium">
            <IndianRupee className="w-3.5 h-3.5 text-amber-600" /> Cost / Rescued
          </div>
          <div className="text-2xl font-bold mt-1 text-amber-800">
            ₹{metrics.costPerRescuedInr}
          </div>
        </div>
      </section>

      {/* Main 3-Column Workspace */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Left: Conversation List */}
        <aside className="lg:col-span-3 border-r border-slate-200 bg-white flex flex-col max-h-[calc(100vh-185px)]">
          <div className="p-3 border-b border-slate-200 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Search AWB, name, city..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="flex gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="flex-1 text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="resolved">Resolved</option>
                <option value="escalated">Escalated</option>
                <option value="rto">RTO</option>
                <option value="opted_out">Opted Out</option>
              </select>
              <select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="flex-1 text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="all">All Brands</option>
                {brands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {filteredConversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No conversations yet. Enter your TMS Sandbox API Key above and
                click <strong>Sync Open NDRs</strong>.
              </div>
            ) : (
              filteredConversations.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full text-left p-3.5 hover:bg-slate-50 transition border-l-4 ${selectedId === c.id
                    ? "bg-emerald-50/60 border-l-emerald-500"
                    : "border-l-transparent"
                    }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900 truncate">
                      {c.awb}
                    </span>
                    {statusBadge(c.status)}
                  </div>
                  <div className="text-xs text-slate-700 mt-1 font-medium truncate">
                    {c.ndr.customer.name} &bull; {c.ndr.brand}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 flex items-center justify-between">
                    <span className="truncate">{c.ndr.reason_code}</span>
                    <span className="uppercase font-semibold text-slate-500">
                      {c.language}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </aside>

        {/* Center: WhatsApp-style Chat */}
        <section className="lg:col-span-6 flex flex-col bg-[#efeae2] max-h-[calc(100vh-185px)]">
          {selected ? (
            <>
              <div className="px-4 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shadow-sm">
                <div>
                  <div className="font-semibold text-sm flex items-center gap-2">
                    <span>
                      {selected.ndr.customer.name} ({selected.awb})
                    </span>
                    {selected.humanTakeover && (
                      <span className="text-[11px] bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full font-semibold">
                        Human Takeover
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {selected.ndr.brand} &bull; {selected.ndr.reason_code} &bull;
                    COD ₹{selected.ndr.cod_amount}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={translateTarget}
                    onChange={(e) => {
                      setTranslateTarget(e.target.value);
                      setTranslations({});
                    }}
                    title="Translate messages to"
                    className="text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-slate-50 font-medium"
                  >
                    <option value="en">Translate → EN</option>
                    <option value="hi">Translate → HI</option>
                    <option value="hinglish">Translate → HINGLISH</option>
                    <option value="ta">Translate → TA</option>
                  </select>
                  <select
                    value={selected.language}
                    onChange={(e) => handleLanguageChange(e.target.value)}
                    title="Conversation Language"
                    className="text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white font-medium"
                  >
                    <option value="en">EN</option>
                    <option value="hi">HI</option>
                    <option value="hinglish">HINGLISH</option>
                    <option value="ta">TA</option>
                  </select>
                  <button
                    onClick={handleSendReminder}
                    disabled={
                      selected.reminderSent || selected.status !== "active"
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    {selected.reminderSent ? "Reminder Sent" : "Send 1 Reminder"}
                  </button>
                  <button
                    onClick={handleToggleTakeover}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg transition cursor-pointer ${selected.humanTakeover
                      ? "bg-purple-600 text-white hover:bg-purple-700"
                      : "bg-slate-900 text-white hover:bg-slate-800"
                      }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    {selected.humanTakeover
                      ? "Hand Back to AI"
                      : "Human Takeover"}
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {selected.messages.map((m) => {
                  const isCustomer = m.sender === "customer";
                  const isOps = m.sender === "ops";
                  return (
                    <div
                      key={m.id}
                      className={`flex ${isCustomer ? "justify-start" : "justify-end"
                        }`}
                    >
                      <div
                        className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${isCustomer
                          ? "bg-white text-slate-900 rounded-tl-none"
                          : isOps
                            ? "bg-purple-600 text-white rounded-tr-none"
                            : "bg-[#d9fdd3] text-slate-900 rounded-tr-none"
                          }`}
                      >
                        <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider opacity-60 mb-1">
                          {isCustomer ? (
                            <User className="w-3 h-3" />
                          ) : (
                            <Bot className="w-3 h-3" />
                          )}
                          {m.sender}
                        </div>
                        <div className="whitespace-pre-wrap leading-relaxed">
                          {m.text}
                        </div>
                        {translations[m.id] && (
                          <div className="mt-1.5 pt-1.5 border-t border-black/10 text-xs italic opacity-85">
                            {translations[m.id]}
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2 mt-1">
                          <button
                            onClick={() => handleTranslate(m.id, m.text)}
                            className="inline-flex items-center gap-1 text-[10px] opacity-60 hover:opacity-100 cursor-pointer"
                          >
                            <Languages className="w-3 h-3" />
                            {translations[m.id] ? "Hide" : "Translate"}
                          </button>
                          <span className="text-[10px] opacity-50">
                            {new Date(m.timestamp).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {sending && (
                  <div className="flex justify-end">
                    <div className="bg-[#d9fdd3] text-slate-600 text-xs px-3 py-2 rounded-2xl rounded-tr-none shadow-sm animate-pulse">
                      Agent is typing...
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Quick Simulation Chips + Input */}
              <div className="bg-white border-t border-slate-200 p-3 space-y-2">
                {replyMode === "customer" && selected.status === "active" && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    {QUICK_REPLIES.map((q) => (
                      <button
                        key={q.label}
                        onClick={() => handleSendMessage(q.text)}
                        disabled={sending}
                        className="shrink-0 text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 border border-slate-200 transition cursor-pointer"
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <select
                    value={replyMode}
                    onChange={(e) =>
                      setReplyMode(e.target.value as "customer" | "ops")
                    }
                    className="text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-slate-50 font-medium"
                  >
                    <option value="customer">Simulate Customer</option>
                    <option value="ops">Send as Ops</option>
                  </select>
                  <input
                    type="text"
                    placeholder={
                      replyMode === "ops"
                        ? "Type manual ops message..."
                        : "Type customer reply (English, Hindi, Hinglish, Tamil, or STOP)..."
                    }
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSendMessage()}
                    className="flex-1 text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    onClick={() => handleSendMessage()}
                    disabled={sending || !replyText.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg disabled:opacity-50 transition cursor-pointer"
                  >
                    <Send className="w-4 h-4" /> Send
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-500 text-sm gap-2">
              <MessageSquare className="w-8 h-8 text-slate-400" />
              <span>Select a conversation from the left panel</span>
            </div>
          )}
        </section>

        {/* Right: Customer Details & Shipment Timeline */}
        <aside className="lg:col-span-3 border-l border-slate-200 bg-white p-4 overflow-y-auto max-h-[calc(100vh-185px)] space-y-5">
          {selected ? (
            <>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Shipment Info
                  </span>
                  {statusBadge(selected.status)}
                </div>
                <div className="text-xs text-slate-700 flex items-start gap-1.5">
                  <Package className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
                  <span>
                    <strong>{selected.ndr.brand}</strong> &bull; COD ₹
                    {selected.ndr.cod_amount}
                  </span>
                </div>
                <div className="text-xs text-slate-600 flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
                  <span>
                    {selected.ndr.address.line1}, {selected.ndr.address.city} -{" "}
                    {selected.ndr.address.pincode}
                  </span>
                </div>
              </div>

              <div>
                <h2 className="text-sm font-semibold mb-3 flex items-center gap-1.5 text-slate-800">
                  <ShieldAlert className="w-4 h-4 text-emerald-600" />
                  Shipment Timeline
                </h2>
                <div className="relative pl-4 border-l-2 border-slate-200 space-y-4">
                  {selected.timeline.map((ev) => (
                    <div key={ev.id} className="relative">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-white absolute -left-[21px] top-1" />
                      <div className="text-xs font-semibold text-slate-800">
                        {ev.type}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        {ev.description}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">
                        {new Date(ev.timestamp).toLocaleTimeString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="text-xs text-slate-400">
              No shipment selected.
            </div>
          )}
        </aside>
      </main>
    </div>
  );
}
