"use client";

import React, { useState } from "react";
import {
  ArrowLeftRight,
  CheckCircle2,
  GitBranch,
  Layers,
  Mail,
  Sparkles,
} from "lucide-react";
import type { UserProfile } from "@/lib/types";

interface AuthGateProps {
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthGate({ onAuthenticated }: AuthGateProps) {
  const [tab, setTab] = useState<"signin" | "magic">("signin");
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [magicResult, setMagicResult] = useState<{
    message: string;
    instantLink?: string;
  } | null>(null);

  async function handleGuestDemo() {
    setError(null);
    setGuestLoading(true);
    try {
      const res = await fetch("/api/auth/guest", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to enter Guest Demo mode");
        return;
      }
      onAuthenticated(json.user);
    } catch {
      setError("Network error while starting Guest Demo");
    } finally {
      setGuestLoading(false);
    }
  }

  async function handleEmailAuth(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, displayName }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Authentication failed");
        return;
      }
      onAuthenticated(json.user);
    } catch {
      setError("Network error during authentication");
    } finally {
      setLoading(false);
    }
  }

  async function handleMagicLink(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMagicResult(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/magic-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, displayName }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to create magic link");
        return;
      }
      setMagicResult({
        message: json.message,
        instantLink: json.instantLink,
      });
    } catch {
      setError("Network error while generating magic link");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-shell">
        <section className="auth-hero">
          <div>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: "0.75rem",
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "var(--emerald)",
                marginBottom: 14,
              }}
            >
              <Layers size={15} />
              Physical Commander Collection Manager
            </div>
            <h1>Track every sleeve, staple, and cross-deck swap.</h1>
            <p>
              Built for Commander players who share high-value staples across
              multiple physical decks. Know exactly which deck holds your Sol
              Ring, resolve cannibalization conflicts with XOR donor overrides,
              and check off physical sleeve transfers in real time.
            </p>

            <div className="feature-list">
              <div className="feature-item">
                <GitBranch
                  size={18}
                  style={{ color: "var(--amber)", flexShrink: 0, marginTop: 2 }}
                />
                <div>
                  <div className="feature-item-title">
                    3-Column Conflict Tree & XOR Override
                  </div>
                  <div className="feature-item-desc">
                    Spot 100% single-deck donors automatically, or override to
                    keep your favorite deck intact for game night.
                  </div>
                </div>
              </div>

              <div className="feature-item">
                <ArrowLeftRight
                  size={18}
                  style={{ color: "var(--emerald)", flexShrink: 0, marginTop: 2 }}
                />
                <div>
                  <div className="feature-item-title">
                    Live Scryfall Card Swaps & Smart Merging
                  </div>
                  <div className="feature-item-desc">
                    Swap cards like Silent Clearing → Swamp with automatic
                    quantity merging, binder return alerts, and audit logging.
                  </div>
                </div>
              </div>

              <div className="feature-item">
                <CheckCircle2
                  size={18}
                  style={{ color: "var(--sky)", flexShrink: 0, marginTop: 2 }}
                />
                <div>
                  <div className="feature-item-title">
                    Sleeve Transfer Tasklist & Custom Printings
                  </div>
                  <div className="feature-item-desc">
                    Carry over saved Scryfall printings during physical
                    resleeving and persist every change across desktop & tablet.
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
            Powered by Scryfall live card art & persistent multi-user storage.
          </div>
        </section>

        <section className="auth-card">
          <div>
            <h2 style={{ margin: "0 0 6px", fontSize: "1.25rem" }}>
              Access Your Decks
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: "0.84rem",
                color: "var(--text-secondary)",
              }}
            >
              Jump straight in with an isolated Guest Demo or sign in to sync
              across devices.
            </p>
          </div>

          <button
            type="button"
            id="guest-demo-btn"
            className="btn btn-emerald"
            style={{ width: "100%", padding: "11px 16px", fontSize: "0.92rem" }}
            onClick={handleGuestDemo}
            disabled={guestLoading}
          >
            {guestLoading ? (
              <span className="spinner" />
            ) : (
              <Sparkles size={16} />
            )}
            Enter Instant Guest Demo
          </button>

          <div className="divider-line">or sign in with email</div>

          <div className="auth-tabs">
            <button
              type="button"
              className={`auth-tab ${tab === "signin" ? "active" : ""}`}
              onClick={() => {
                setTab("signin");
                setError(null);
              }}
            >
              Email & Password
            </button>
            <button
              type="button"
              className={`auth-tab ${tab === "magic" ? "active" : ""}`}
              onClick={() => {
                setTab("magic");
                setError(null);
              }}
            >
              Magic Link
            </button>
          </div>

          {tab === "signin" ? (
            <form
              onSubmit={handleEmailAuth}
              style={{ display: "grid", gap: 12 }}
            >
              {isRegister && (
                <div>
                  <label className="field-label" htmlFor="auth-display-name">
                    Display Name
                  </label>
                  <input
                    id="auth-display-name"
                    className="input"
                    placeholder="Planeswalker Name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>
              )}

              <div>
                <label className="field-label" htmlFor="auth-email">
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  className="input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div>
                <label className="field-label" htmlFor="auth-password">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  className="input"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              {error && <div className="alert-banner danger">{error}</div>}

              <button
                type="submit"
                id="auth-submit-btn"
                className="btn"
                style={{ width: "100%", padding: "10px 14px" }}
                disabled={loading}
              >
                {loading ? <span className="spinner" /> : null}
                {isRegister ? "Create Private Account" : "Sign In"}
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setIsRegister((v) => !v);
                  setError(null);
                }}
              >
                {isRegister
                  ? "Already have an account? Sign in"
                  : "New here? Create an account"}
              </button>
            </form>
          ) : (
            <form
              onSubmit={handleMagicLink}
              style={{ display: "grid", gap: 12 }}
            >
              <div>
                <label className="field-label" htmlFor="magic-email">
                  Email Address
                </label>
                <input
                  id="magic-email"
                  type="email"
                  required
                  className="input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              {error && <div className="alert-banner danger">{error}</div>}

              {magicResult && (
                <div className="alert-banner emerald" style={{ flexDirection: "column" }}>
                  <span>{magicResult.message}</span>
                  {magicResult.instantLink && (
                    <a
                      href={magicResult.instantLink}
                      className="btn btn-sm btn-emerald"
                      style={{ marginTop: 6 }}
                    >
                      Open Magic Sign-In Link
                    </a>
                  )}
                </div>
              )}

              <button
                type="submit"
                className="btn"
                style={{ width: "100%", padding: "10px 14px" }}
                disabled={loading}
              >
                {loading ? <span className="spinner" /> : <Mail size={15} />}
                Send Magic Link
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
