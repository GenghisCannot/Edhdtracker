"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Layers,
  LogOut,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from "lucide-react";
import type { UserProfile } from "@/lib/types";

interface TopNavProps {
  user: UserProfile | null;
  deckTitle?: string;
  onUserChange?: (user: UserProfile | null) => void;
}

export function TopNav({ user, deckTitle, onUserChange }: TopNavProps) {
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    if (onUserChange) {
      onUserChange(null);
    } else {
      window.location.href = "/";
    }
  }

  async function handleUpgrade(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, displayName }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to link email");
        return;
      }
      setShowUpgradeModal(false);
      onUserChange?.(json.user);
    } catch {
      setError("Network error while saving account");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <header className="top-nav">
        <div className="nav-left">
          <Link href="/" className="brand-link" id="nav-brand-link">
            <span className="brand-mark">
              <Layers size={18} />
            </span>
            <span>EDH DECK TRACKER</span>
          </Link>
          {deckTitle && (
            <>
              <span className="nav-sep">/</span>
              <span className="nav-crumb" title={deckTitle}>
                {deckTitle}
              </span>
            </>
          )}
        </div>

        <div className="nav-right">
          {user && (
            <>
              <div
                className={`user-pill ${user.isGuest ? "guest" : ""}`}
                title={user.email ?? "Isolated Guest Demo Session"}
              >
                {user.isGuest ? <Sparkles size={13} /> : <User size={13} />}
                <span>{user.isGuest ? "Guest Demo" : user.displayName}</span>
              </div>

              {user.isGuest && (
                <button
                  type="button"
                  id="upgrade-guest-btn"
                  className="btn btn-sm btn-emerald-soft"
                  onClick={() => setShowUpgradeModal(true)}
                >
                  <ShieldCheck size={14} />
                  Save Account
                </button>
              )}

              <button
                type="button"
                id="logout-btn"
                className="btn btn-sm btn-ghost"
                onClick={handleLogout}
                title="Sign out"
              >
                <LogOut size={14} />
                Sign Out
              </button>
            </>
          )}
        </div>
      </header>

      {showUpgradeModal && (
        <div
          className="modal-backdrop"
          onClick={() => setShowUpgradeModal(false)}
        >
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Save Guest Collection to Your Email</h2>
              <button
                type="button"
                className="modal-close"
                onClick={() => setShowUpgradeModal(false)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleUpgrade}>
              <div className="modal-body" style={{ display: "grid", gap: 14 }}>
                <div className="alert-banner emerald">
                  <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>
                    All your current decks, verification counts, custom printings,
                    and audit logs will stay linked so you can sign in from both
                    desktop and tablet browsers.
                  </span>
                </div>
                <div>
                  <label className="field-label" htmlFor="upgrade-name">
                    Display Name
                  </label>
                  <input
                    id="upgrade-name"
                    className="input"
                    placeholder="e.g. Jace Beleren"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="upgrade-email">
                    Email Address
                  </label>
                  <input
                    id="upgrade-email"
                    type="email"
                    required
                    className="input"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="upgrade-password">
                    Password (min 6 characters)
                  </label>
                  <input
                    id="upgrade-password"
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
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setShowUpgradeModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-emerald"
                  disabled={saving}
                >
                  {saving ? <span className="spinner" /> : null}
                  Save Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
