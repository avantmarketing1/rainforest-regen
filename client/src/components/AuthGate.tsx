import React, { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, ShieldCheck, Trees } from "lucide-react";
import { api } from "../api";
import type { LandownerUser } from "../types";

interface Props {
  onAuthenticated: (user: LandownerUser) => void;
}

export function AuthGate({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "reset">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const rt = sp.get("reset");
    const m = sp.get("mode");
    if (rt) {
      setResetToken(rt);
      setMode("reset");
    } else if (m === "login") {
      setMode("login");
    }
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (mode === "login") {
        const res = await api.login(email, password);
        onAuthenticated(res.user);
      } else if (mode === "register") {
        const res = await api.register(name, email, password);
        onAuthenticated(res.user);
      } else if (mode === "forgot") {
        const res = await api.forgot(email);
        setNotice(res.message || "If an account exists, a password reset link has been sent.");
      } else if (mode === "reset") {
        const res = await api.reset(resetToken, password);
        const url = new URL(window.location.href);
        url.searchParams.delete("reset");
        window.history.replaceState({}, "", url.toString());
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#15281f] via-[#1f3a2e] to-[#284d3c] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#fbf8f2] rounded-2xl shadow-2xl border border-[#e3d9c6] p-7 space-y-5">
        <div className="text-center space-y-1.5">
          <img src="/rainforest/app/icon.svg" alt="Big Scrub Regen" className="w-14 h-14 mx-auto rounded-2xl shadow" />
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#c8892f]">
            Field to Forest · Free Landowner Tools
          </div>
          <h1 className="text-2xl font-bold text-[#1f3a2e]">Big Scrub Rainforest Regen</h1>
          <p className="text-xs text-[#6e6a60]">
            One free unified account unlocks <strong>Big Scrub Regen Planner</strong> &amp; <strong>Canopy Permaculture App</strong> with cloud sync across devices.
          </p>
        </div>

        {mode === "login" || mode === "register" ? (
          <div className="grid grid-cols-2 gap-1.5 bg-[#efe7d8] p-1 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`py-2 rounded-lg transition ${mode === "register" ? "bg-[#1f3a2e] text-white shadow-sm" : "text-[#4c4840]"}`}
            >
              Create Free Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`py-2 rounded-lg transition ${mode === "login" ? "bg-[#1f3a2e] text-white shadow-sm" : "text-[#4c4840]"}`}
            >
              Sign In (Canopy / FTF)
            </button>
          </div>
        ) : null}

        <form onSubmit={submit} className="space-y-3.5">
          {mode === "register" ? (
            <div>
              <label className="block text-xs font-semibold text-[#1f3a2e] mb-1">Your Name</label>
              <input
                className="ftf-input"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Sarah Mitchell"
              />
            </div>
          ) : null}

          {mode !== "reset" ? (
            <div>
              <label className="block text-xs font-semibold text-[#1f3a2e] mb-1">Email Address</label>
              <input
                type="email"
                className="ftf-input"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@property.com.au"
              />
            </div>
          ) : null}

          {mode !== "forgot" ? (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-[#1f3a2e]">
                  {mode === "reset" ? "New Password (6+ chars)" : "Password"}
                </label>
                {mode === "login" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("forgot");
                      setError(null);
                    }}
                    className="text-[11px] font-semibold text-[#c8892f] hover:underline"
                  >
                    Forgot password?
                  </button>
                ) : null}
              </div>
              <input
                type="password"
                className="ftf-input"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
          ) : null}

          {error ? (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800">{error}</div>
          ) : null}
          {notice ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          ) : null}

          <button type="submit" disabled={loading} className="ftf-btn ftf-btn-primary w-full py-2.5">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : mode === "reset" ? <KeyRound className="w-4 h-4" /> : <Trees className="w-4 h-4" />}
            {mode === "register"
              ? "Create Free Landowner Account →"
              : mode === "login"
                ? "Sign In & Open Map →"
                : mode === "forgot"
                  ? "Email Password Reset Link"
                  : "Set New Password & Sign In"}
          </button>

          {mode === "forgot" || mode === "reset" ? (
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
                setNotice(null);
              }}
              className="w-full text-center text-xs font-semibold text-[#1f3a2e] hover:underline pt-1"
            >
              Back to Sign In
            </button>
          ) : null}
        </form>

        <div className="rounded-xl bg-[#f5efe3] border border-[#e5dac5] p-3 text-[11px] text-[#575248] flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-[#1f3a2e] shrink-0 mt-0.5" />
          <span>
            100% free for landowners. Your maps and planting plans sync securely to your account so you can export grant-ready PDFs and nursery order sheets anytime.
          </span>
        </div>

        <div className="text-center">
          <a href="https://fieldtoforestfarm.com.au/rainforest" className="inline-flex items-center gap-1 text-xs text-[#6e6a60] hover:text-[#1f3a2e]">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Big Scrub Rainforest Overview
          </a>
        </div>
      </div>
    </div>
  );
}
