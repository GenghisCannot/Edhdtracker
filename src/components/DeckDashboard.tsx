"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Database,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { DeckSummary } from "@/lib/types";

interface DeckDashboardProps {
  initialDecks: DeckSummary[];
  onDecksUpdated?: (decks: DeckSummary[]) => void;
}

const SLEEVE_COLORS = [
  "Obsidian Black",
  "Sapphire Blue",
  "Crimson Red",
  "Forest Green",
  "Emerald Teal",
  "Ivory White",
  "Amber Gold",
  "Slate Silver",
];

export function DeckDashboard({
  initialDecks,
  onDecksUpdated,
}: DeckDashboardProps) {
  const [decks, setDecks] = useState<DeckSummary[]>(initialDecks);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<{ msg: string; error?: boolean } | null>(
    null
  );

  // Create Deck Modal state
  const [showCreate, setShowCreate] = useState(false);
  const [newDeckName, setNewDeckName] = useState("");
  const [newCmdQuery, setNewCmdQuery] = useState("");
  const [cmdSuggestions, setCmdSuggestions] = useState<string[]>([]);
  const [newSleeveColor, setNewSleeveColor] = useState("Obsidian Black");
  const [creating, setCreating] = useState(false);

  // Delete Confirmation Modal state
  const [deleteTarget, setDeleteTarget] = useState<DeckSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setDecks(initialDecks);
  }, [initialDecks]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  // Scryfall autocomplete for Create Deck Commander input
  useEffect(() => {
    if (!showCreate || newCmdQuery.trim().length < 2) {
      setCmdSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/scryfall/autocomplete?q=${encodeURIComponent(newCmdQuery)}`
        );
        if (res.ok) {
          const json = await res.json();
          setCmdSuggestions((json.data ?? []).slice(0, 6));
        }
      } catch {
        setCmdSuggestions([]);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [newCmdQuery, showCreate]);

  function updateDecks(next: DeckSummary[]) {
    setDecks(next);
    onDecksUpdated?.(next);
  }

  async function handleSeedSampleDecks() {
    setSeeding(true);
    try {
      const res = await fetch("/api/decks/seed", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setToast({
          msg: json.error || "Failed to load sample decks",
          error: true,
        });
        return;
      }
      updateDecks(json.decks);
      setToast({
        msg:
          json.createdCount > 0
            ? `Loaded ${json.createdCount} sample Commander decks with Scryfall artwork!`
            : "Sample decks are already loaded in your collection.",
      });
    } catch {
      setToast({ msg: "Network error while loading sample decks", error: true });
    } finally {
      setSeeding(false);
    }
  }

  async function handleCreateDeck(e: React.FormEvent) {
    e.preventDefault();
    if (!newDeckName.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/decks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newDeckName.trim(),
          commanderName: newCmdQuery.trim() || undefined,
          sleeveColor: newSleeveColor,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setToast({ msg: json.error || "Failed to create deck", error: true });
        return;
      }
      updateDecks([json.deck, ...decks]);
      setShowCreate(false);
      setNewDeckName("");
      setNewCmdQuery("");
      setCmdSuggestions([]);
      setToast({ msg: `Created deck "${json.deck.name}"` });
    } catch {
      setToast({ msg: "Network error creating deck", error: true });
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteConfirmed() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/decks/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setToast({ msg: json.error || "Failed to delete deck", error: true });
        return;
      }
      const next = decks.filter((d) => d.id !== deleteTarget.id);
      updateDecks(next);
      setToast({ msg: `Deleted "${deleteTarget.name}"` });
      setDeleteTarget(null);
    } catch {
      setToast({ msg: "Network error deleting deck", error: true });
    } finally {
      setDeleting(false);
    }
  }

  const activeCount = decks.filter((d) => d.status === "ACTIVE").length;
  const pendingCount = decks.filter((d) => d.status === "SWAP_PENDING").length;
  const totalVerified = decks.reduce((s, d) => s + d.verifiedCards, 0);
  const totalCards = decks.reduce((s, d) => s + d.totalCards, 0);

  return (
    <main className="page-container">
      <div className="dashboard-header">
        <div>
          <h1>Commander Deck Dashboard</h1>
          <p className="dashboard-sub">
            Manage physical sleeves, shared staples, and activation transfers
            across your EDH collection.
          </p>
        </div>

        <div className="dashboard-actions">
          <button
            type="button"
            id="load-sample-decks-btn"
            className="btn btn-sky-soft"
            onClick={handleSeedSampleDecks}
            disabled={seeding}
          >
            {seeding ? <span className="spinner" /> : <Sparkles size={15} />}
            Load Sample Decks (Urza, Edgar Markov, Helga)
          </button>

          <button
            type="button"
            id="create-deck-btn"
            className="btn btn-emerald"
            onClick={() => setShowCreate(true)}
          >
            <Plus size={16} />
            New Deck
          </button>
        </div>
      </div>

      <section className="stats-strip" aria-label="Collection summary">
        <div className="stat-tile">
          <div className="stat-tile-label">Total Decks</div>
          <div className="stat-tile-value">{decks.length}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-label">Active / Ready</div>
          <div className="stat-tile-value" style={{ color: "var(--emerald)" }}>
            {activeCount}
          </div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-label">Swap Pending</div>
          <div
            className="stat-tile-value"
            style={{ color: pendingCount > 0 ? "var(--amber)" : "var(--text-secondary)" }}
          >
            {pendingCount}
          </div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-label">Verified Cards</div>
          <div className="stat-tile-value">
            {totalVerified}
            <span
              style={{
                fontSize: "0.95rem",
                color: "var(--text-muted)",
                fontWeight: 500,
              }}
            >
              {" "}
              / {totalCards}
            </span>
          </div>
        </div>
      </section>

      {decks.length === 0 ? (
        <div className="empty-state">
          <div
            className="brand-mark"
            style={{ width: 48, height: 48, margin: "0 auto" }}
          >
            <Layers size={24} />
          </div>
          <h2>No Commander Decks Yet</h2>
          <p>
            Create your first deck and paste a decklist, or load our curated
            sample decks (Urza, Edgar Markov, Helga + Chulane donor) to test
            cross-deck cannibalization, card swaps, and sleeve transfer
            checklists immediately.
          </p>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: 10,
            }}
          >
            <button
              type="button"
              className="btn btn-emerald"
              onClick={handleSeedSampleDecks}
              disabled={seeding}
            >
              {seeding ? <span className="spinner" /> : <Database size={15} />}
              Load Sample Decks (Urza, Edgar Markov, Helga)
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setShowCreate(true)}
            >
              <Plus size={15} />
              Create Blank Deck
            </button>
          </div>
        </div>
      ) : (
        <section className="deck-grid" aria-label="Commander decks">
          {decks.map((deck) => {
            const denominator = deck.totalCards > 0 ? deck.totalCards : 100;
            const pct = Math.min(
              100,
              Math.round((deck.verifiedCards / denominator) * 100)
            );
            const statusLabel = deck.status.replace("_", " ");

            return (
              <article
                key={deck.id}
                className={`deck-card status-${deck.status}`}
                data-deck-id={deck.id}
              >
                <div className="deck-banner">
                  {deck.commanderArtCrop || deck.commanderImage ? (
                    <img
                      src={deck.commanderArtCrop || deck.commanderImage || ""}
                      alt={deck.commanderName || deck.name}
                    />
                  ) : (
                    <div
                      style={{
                        height: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "var(--text-muted)",
                        fontSize: "0.82rem",
                      }}
                    >
                      No Commander Art Assigned
                    </div>
                  )}
                  <div className="deck-banner-overlay" />
                  <div className="deck-banner-top">
                    <span className={`status-pill ${deck.status}`}>
                      <span className="dot" />
                      {statusLabel}
                    </span>

                    <button
                      type="button"
                      className="deck-delete-btn"
                      title={`Delete ${deck.name}`}
                      aria-label={`Delete ${deck.name}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setDeleteTarget(deck);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <div className="deck-card-body">
                  <div>
                    <Link href={`/decks/${deck.id}`}>
                      <h2 className="deck-card-title">{deck.name}</h2>
                    </Link>
                    <div className="deck-card-meta">
                      <span>
                        {deck.commanderName || "Unassigned Commander"}
                      </span>
                      <span className="sleeve-tag">{deck.sleeveColor}</span>
                    </div>
                  </div>

                  <div className="progress-block">
                    <div className="progress-labels">
                      <span>Verified Sleeves</span>
                      <span className="progress-count">
                        {deck.verifiedCards} / {denominator}
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className={`progress-fill ${
                          deck.status === "SWAP_PENDING" ? "amber" : ""
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {deck.pendingTasksCount > 0 && (
                    <div
                      style={{
                        fontSize: "0.76rem",
                        color: "var(--amber)",
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <AlertTriangle size={13} />
                      {deck.pendingTasksCount} physical transfer task(s) pending
                    </div>
                  )}

                  <Link
                    href={`/decks/${deck.id}`}
                    className="btn"
                    style={{ width: "100%", marginTop: "auto" }}
                  >
                    Open Deck Checklist
                    <ArrowRight size={14} />
                  </Link>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Create Deck Modal */}
      {showCreate && (
        <div
          className="modal-backdrop"
          onClick={() => setShowCreate(false)}
        >
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Create Commander Deck</h2>
              <button
                type="button"
                className="modal-close"
                onClick={() => setShowCreate(false)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateDeck}>
              <div className="modal-body" style={{ display: "grid", gap: 14 }}>
                <div>
                  <label className="field-label" htmlFor="new-deck-name">
                    Deck Name
                  </label>
                  <input
                    id="new-deck-name"
                    required
                    className="input"
                    placeholder="e.g. Atraxa, Praetors' Voice"
                    value={newDeckName}
                    onChange={(e) => setNewDeckName(e.target.value)}
                  />
                </div>

                <div className="autocomplete-wrap">
                  <label className="field-label" htmlFor="new-deck-commander">
                    Commander (Optional — Scryfall Live Search)
                  </label>
                  <input
                    id="new-deck-commander"
                    className="input"
                    placeholder="Search any legendary creature..."
                    value={newCmdQuery}
                    onChange={(e) => setNewCmdQuery(e.target.value)}
                  />
                  {cmdSuggestions.length > 0 && (
                    <div className="autocomplete-menu">
                      <div className="autocomplete-head">Scryfall</div>
                      {cmdSuggestions.map((name) => (
                        <button
                          key={name}
                          type="button"
                          className="autocomplete-option"
                          onClick={() => {
                            setNewCmdQuery(name);
                            if (!newDeckName.trim()) setNewDeckName(name);
                            setCmdSuggestions([]);
                          }}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="field-label" htmlFor="new-deck-sleeve">
                    Physical Sleeve Color
                  </label>
                  <select
                    id="new-deck-sleeve"
                    className="select"
                    value={newSleeveColor}
                    onChange={(e) => setNewSleeveColor(e.target.value)}
                  >
                    {SLEEVE_COLORS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setShowCreate(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="confirm-create-deck-btn"
                  className="btn btn-emerald"
                  disabled={creating || !newDeckName.trim()}
                >
                  {creating ? <span className="spinner" /> : <Plus size={15} />}
                  Create Deck
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="modal-backdrop"
          onClick={() => setDeleteTarget(null)}
        >
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Delete Deck?</h2>
              <button
                type="button"
                className="modal-close"
                onClick={() => setDeleteTarget(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ display: "grid", gap: 12 }}>
              <div className="alert-banner danger">
                <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  Are you sure you want to permanently delete{" "}
                  <strong>{deleteTarget.name}</strong>? All cards, verification
                  progress, pending transfers, and history logs for this deck
                  will be removed.
                </span>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn"
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                id="confirm-delete-deck-btn"
                className="btn btn-danger-soft"
                onClick={handleDeleteConfirmed}
                disabled={deleting}
              >
                {deleting ? <span className="spinner" /> : <Trash2 size={14} />}
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast-banner ${toast.error ? "error" : ""}`}>
          <span>{toast.msg}</span>
        </div>
      )}
    </main>
  );
}
