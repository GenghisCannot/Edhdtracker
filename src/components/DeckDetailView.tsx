"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Crown,
  Download,
  History,
  LayoutGrid,
  List,
  Maximize2,
  Minus,
  Palette,
  Play,
  Plus,
  PowerOff,
  Search,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import type {
  ConflictAnalysisResponse,
  CrossDeckOwnerEntry,
  DeckCard,
  DeckDetailResponse,
  TransferTask,
} from "@/lib/types";
import { ManaCost } from "./ManaCost";
import { SwapCardModal } from "./SwapCardModal";
import { ConflictTreeModal } from "./ConflictTreeModal";
import { ArtSwapperModal } from "./ArtSwapperModal";
import { AssignCommanderModal } from "./AssignCommanderModal";
import { ExportDecklistModal, ImportDecklistModal } from "./ImportExportModals";

type ViewMode = "compact" | "medium" | "actual";
type CategoryFilter =
  | "All"
  | "Creatures"
  | "Instants & Sorceries"
  | "Artifacts & Enchantments"
  | "Planeswalkers"
  | "Lands";

interface DeckDetailViewProps {
  deckId: string;
  onDeckTitleLoaded?: (title: string) => void;
}

function formatShortTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function matchesCategory(card: DeckCard, cat: CategoryFilter): boolean {
  if (cat === "All") return true;
  if (cat === "Creatures") return card.category === "Creature";
  if (cat === "Instants & Sorceries")
    return card.category === "Instant" || card.category === "Sorcery";
  if (cat === "Artifacts & Enchantments")
    return card.category === "Artifact" || card.category === "Enchantment";
  if (cat === "Planeswalkers") return card.category === "Planeswalker";
  if (cat === "Lands") return card.category === "Land";
  return true;
}

export function DeckDetailView({
  deckId,
  onDeckTitleLoaded,
}: DeckDetailViewProps) {
  const [data, setData] = useState<DeckDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; error?: boolean } | null>(
    null
  );

  // Checklist UI controls
  const [viewMode, setViewMode] = useState<ViewMode>("compact");
  const [actualCardWidth, setActualCardWidth] = useState<number>(235);
  const [hideVerified, setHideVerified] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("All");
  const [auditExpanded, setAuditExpanded] = useState(true);

  // Modals
  const [swapTarget, setSwapTarget] = useState<DeckCard | null>(null);
  const [artTarget, setArtTarget] = useState<DeckCard | null>(null);
  const [showAssignCommander, setShowAssignCommander] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [conflictAnalysis, setConflictAnalysis] =
    useState<ConflictAnalysisResponse | null>(null);
  const [checkingActivation, setCheckingActivation] = useState(false);
  const [finalizingTransfers, setFinalizingTransfers] = useState(false);
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null);

  // Floating hover states (Small Art card preview & Cross-Deck Collection popover)
  const [hoveredCardPreview, setHoveredCardPreview] = useState<{
    imageUri: string;
    name: string;
    x: number;
    y: number;
  } | null>(null);

  const [hoveredCollection, setHoveredCollection] = useState<{
    cardName: string;
    owners: CrossDeckOwnerEntry[];
    x: number;
    y: number;
  } | null>(null);

  const showToast = useCallback((msg: string, isError = false) => {
    setToast({ msg, error: isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadDeck = useCallback(async () => {
    try {
      const res = await fetch(`/api/decks/${deckId}`, { cache: "no-store" });
      if (res.status === 401) {
        window.location.href = "/";
        return;
      }
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.error || "Deck not found");
        setLoading(false);
        return;
      }
      const json = (await res.json()) as DeckDetailResponse;
      setData(json);
      onDeckTitleLoaded?.(json.deck.name);
      setError(null);
    } catch {
      setError("Network error while loading deck");
    } finally {
      setLoading(false);
    }
  }, [deckId, onDeckTitleLoaded]);

  useEffect(() => {
    loadDeck();
  }, [loadDeck]);

  // Filtered cards list
  const visibleCards = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.cards.filter((card) => {
      // Hide Verified Toggle: filter out fully verified (checkedCount === qty), keep unverified & partial visible
      if (hideVerified && card.checkedCount >= card.qty) return false;
      if (!matchesCategory(card, categoryFilter)) return false;
      if (q && !card.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, hideVerified, categoryFilter, searchQuery]);

  // Grouped transfer tasks by donor deck
  const groupedTransfers = useMemo(() => {
    if (!data) return [];
    const groups = new Map<
      string,
      {
        donorDeckId: string;
        donorDeckName: string;
        donorCommanderImage: string | null;
        donorSleeveColor: string;
        tasks: TransferTask[];
      }
    >();
    for (const task of data.transferTasks) {
      let g = groups.get(task.donorDeckId);
      if (!g) {
        g = {
          donorDeckId: task.donorDeckId,
          donorDeckName: task.donorDeckName,
          donorCommanderImage: task.donorCommanderImage,
          donorSleeveColor: task.donorSleeveColor,
          tasks: [],
        };
        groups.set(task.donorDeckId, g);
      }
      g.tasks.push(task);
    }
    return Array.from(groups.values());
  }, [data]);

  const hasSidebar = Boolean(
    data && (data.transferTasks.length > 0 || data.deck.status === "SWAP_PENDING")
  );
  const completedTasksCount =
    data?.transferTasks.filter((t) => t.completed).length ?? 0;
  const totalTasksCount = data?.transferTasks.length ?? 0;
  const allTasksTicked =
    totalTasksCount > 0 && completedTasksCount === totalTasksCount;

  // Update card verification count
  async function handleSetCheckedCount(card: DeckCard, nextChecked: number) {
    const clamped = Math.max(0, Math.min(card.qty, nextChecked));
    if (clamped === card.checkedCount) return;

    // Optimistic update
    setData((prev) => {
      if (!prev) return prev;
      const diff = clamped - card.checkedCount;
      return {
        ...prev,
        deck: {
          ...prev.deck,
          verifiedCards: prev.deck.verifiedCards + diff,
        },
        cards: prev.cards.map((c) =>
          c.id === card.id ? { ...c, checkedCount: clamped } : c
        ),
      };
    });

    try {
      const res = await fetch(`/api/decks/${deckId}/cards/${card.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkedCount: clamped }),
      });
      if (!res.ok) {
        await loadDeck();
        showToast("Failed to save verification count", true);
        return;
      }
      // Refresh audit logs quietly
      await loadDeck();
    } catch {
      await loadDeck();
      showToast("Network error saving verification count", true);
    }
  }

  // Click "Set Deck Active": detect conflicts -> open Conflict Tree Modal OR directly activate
  async function handleSetDeckActive() {
    setCheckingActivation(true);
    try {
      const res = await fetch(`/api/decks/${deckId}/conflicts`, {
        cache: "no-store",
      });
      const json = (await res.json()) as ConflictAnalysisResponse;
      if (!res.ok) {
        showToast("Failed to check cross-deck conflicts", true);
        return;
      }
      if (json.conflicts.length > 0) {
        setConflictAnalysis(json);
      } else {
        // No cross-deck conflicts -> activate directly!
        const actRes = await fetch(`/api/decks/${deckId}/activate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ assignments: [] }),
        });
        if (actRes.ok) {
          await loadDeck();
          showToast(`"${data?.deck.name}" is now ACTIVE!`);
        } else {
          showToast("Failed to activate deck", true);
        }
      }
    } catch {
      showToast("Network error checking activation conflicts", true);
    } finally {
      setCheckingActivation(false);
    }
  }

  async function handleDeactivateDeck() {
    const res = await fetch(`/api/decks/${deckId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "INACTIVE" }),
    });
    if (res.ok) {
      await loadDeck();
      showToast(`"${data?.deck.name}" set to INACTIVE.`);
    }
  }

  async function handleConfirmTransferPlan(
    assignments: Array<{ cardName: string; donorDeckId: string; qty: number }>
  ) {
    const res = await fetch(`/api/decks/${deckId}/activate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignments }),
    });
    if (res.ok) {
      await loadDeck();
      showToast(
        "Transfer plan confirmed! Donor deck(s) deactivated — tick off cards as you resleeve them."
      );
    } else {
      showToast("Failed to create transfer plan", true);
    }
  }

  async function handleToggleTransferTask(task: TransferTask) {
    setTogglingTaskId(task.id);
    try {
      const res = await fetch(`/api/decks/${deckId}/transfers/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ completed: !task.completed }),
      });
      if (res.ok) {
        const json = await res.json();
        setData((prev) =>
          prev
            ? {
                ...prev,
                deck: json.deck ?? prev.deck,
                cards: json.cards ?? prev.cards,
                transferTasks: json.transferTasks ?? prev.transferTasks,
                auditLogs: json.auditLogs ?? prev.auditLogs,
                crossDeckOwnership:
                  json.crossDeckOwnership ?? prev.crossDeckOwnership,
              }
            : prev
        );
      } else {
        showToast("Failed to update transfer task", true);
      }
    } finally {
      setTogglingTaskId(null);
    }
  }

  async function handleCompleteAllTransfers(action: "complete" | "cancel") {
    setFinalizingTransfers(true);
    try {
      const res = await fetch(`/api/decks/${deckId}/transfers/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Failed to finalize transfers", true);
        return;
      }
      await loadDeck();
      showToast(
        action === "complete"
          ? `All transfers confirmed! "${data?.deck.name}" is now ACTIVE!`
          : "Transfer plan cancelled."
      );
    } finally {
      setFinalizingTransfers(false);
    }
  }

  function positionFloatingBox(
    clientX: number,
    clientY: number,
    boxWidth: number,
    boxHeight: number
  ) {
    const pad = 16;
    const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
    const vh = typeof window !== "undefined" ? window.innerHeight : 800;
    let x = clientX + 18;
    if (x + boxWidth > vw - pad) {
      x = Math.max(pad, clientX - boxWidth - 18);
    }
    let y = clientY - 40;
    if (y + boxHeight > vh - pad) {
      y = Math.max(pad, vh - boxHeight - pad);
    }
    if (y < pad) y = pad;
    return { x, y };
  }

  if (loading) {
    return (
      <main className="page-container">
        <div
          style={{
            padding: "80px 0",
            textAlign: "center",
            color: "var(--text-secondary)",
          }}
        >
          <span className="spinner" style={{ width: 28, height: 28 }} />
          <div style={{ marginTop: 12 }}>Loading deck checklist...</div>
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="page-container">
        <div className="empty-state">
          <h2>{error || "Deck not found"}</h2>
          <Link href="/" className="btn btn-emerald">
            <ArrowLeft size={15} />
            Back to Dashboard
          </Link>
        </div>
      </main>
    );
  }

  const { deck, cards, auditLogs, crossDeckOwnership } = data;
  const denominator = deck.totalCards > 0 ? deck.totalCards : 100;
  const missingCount = Math.max(0, deck.totalCards - deck.verifiedCards);
  const progressPct = Math.min(
    100,
    Math.round((deck.verifiedCards / denominator) * 100)
  );

  return (
    <main className="page-container">
      {/* Back breadcrumb */}
      <div style={{ marginBottom: 14 }}>
        <Link href="/" className="btn btn-sm btn-ghost">
          <ArrowLeft size={14} />
          All Commander Decks
        </Link>
      </div>

      {/* HERO HEADER */}
      <section className="deck-hero">
        {(deck.commanderArtCrop || deck.commanderImage) && (
          <div
            className="deck-hero-bg"
            style={{
              backgroundImage: `url(${deck.commanderArtCrop || deck.commanderImage})`,
            }}
          />
        )}
        <div className="deck-hero-scrim" />

        <div className="deck-hero-content">
          <div className="deck-hero-left">
            <div className="commander-thumb">
              {deck.commanderImage || deck.commanderArtCrop ? (
                <img
                  src={deck.commanderImage || deck.commanderArtCrop || ""}
                  alt={deck.commanderName || deck.name}
                />
              ) : (
                <Crown size={24} />
              )}
            </div>

            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="deck-hero-title-row">
                <h1>{deck.name}</h1>
                <span className={`status-pill ${deck.status}`} id="deck-status-pill">
                  <span className="dot" />
                  {deck.status.replace("_", " ")}
                </span>
                <span className="sleeve-tag">Sleeve: {deck.sleeveColor}</span>
              </div>

              <div
                style={{
                  fontSize: "0.84rem",
                  color: "var(--text-secondary)",
                }}
              >
                Commander:{" "}
                <strong style={{ color: "var(--text-primary)" }}>
                  {deck.commanderName || "Unassigned"}
                </strong>
              </div>

              <div className="deck-hero-stats">
                <div className="hero-progress-inline">
                  <div className="progress-labels" style={{ marginBottom: 4 }}>
                    <span>
                      Cards Verified:{" "}
                      <strong
                        style={{ color: "var(--emerald)" }}
                        id="deck-verified-count"
                      >
                        {deck.verifiedCards}
                      </strong>
                      /{denominator}
                    </span>
                    <span
                      style={{
                        color:
                          missingCount > 0 ? "#fca5a5" : "var(--emerald)",
                        fontFamily: "var(--font-mono), monospace",
                        fontSize: "0.76rem",
                      }}
                    >
                      Missing: {missingCount}
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className={`progress-fill ${
                        deck.status === "SWAP_PENDING" ? "amber" : ""
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="deck-hero-actions">
            <button
              type="button"
              id="assign-commander-btn"
              className="btn btn-sm"
              onClick={() => setShowAssignCommander(true)}
            >
              <Crown size={14} style={{ color: "var(--amber)" }} />
              Assign Commander
            </button>

            <button
              type="button"
              id="import-decklist-btn"
              className="btn btn-sm"
              onClick={() => setShowImport(true)}
            >
              <Upload size={14} />
              Import
            </button>

            <button
              type="button"
              id="export-decklist-btn"
              className="btn btn-sm"
              onClick={() => setShowExport(true)}
            >
              <Download size={14} />
              Export
            </button>

            {deck.status === "ACTIVE" ? (
              <button
                type="button"
                id="deactivate-deck-btn"
                className="btn btn-sm"
                onClick={handleDeactivateDeck}
              >
                <PowerOff size={14} />
                Set Inactive
              </button>
            ) : (
              <button
                type="button"
                id="set-deck-active-btn"
                className="btn btn-emerald"
                onClick={handleSetDeckActive}
                disabled={checkingActivation}
              >
                {checkingActivation ? (
                  <span className="spinner" />
                ) : (
                  <Play size={14} />
                )}
                Set Deck Active
              </button>
            )}
          </div>
        </div>
      </section>

      {/* MAIN WORKSPACE + OPTIONAL STICKY TRANSFER SIDEBAR */}
      <div className={`workspace-grid ${hasSidebar ? "with-sidebar" : ""}`}>
        <section className="checklist-panel">
          {/* TOOLBAR */}
          <div className="toolbar">
            <div className="toolbar-group">
              <div className="search-wrap">
                <Search size={15} />
                <input
                  id="deck-card-search"
                  className="input"
                  placeholder="Search cards in deck..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <button
                type="button"
                id="hide-verified-toggle"
                className={`toggle-switch ${hideVerified ? "on" : ""}`}
                onClick={() => setHideVerified((v) => !v)}
                aria-pressed={hideVerified}
              >
                <span className="toggle-track">
                  <span className="toggle-knob" />
                </span>
                <span>Hide Verified</span>
              </button>
            </div>

            <div className="toolbar-group">
              <div
                className="view-switcher"
                role="tablist"
                aria-label="Checklist view mode"
              >
                <button
                  type="button"
                  id="view-mode-compact"
                  className={`view-tab ${
                    viewMode === "compact" ? "active" : ""
                  }`}
                  onClick={() => setViewMode("compact")}
                >
                  <List size={14} />
                  Small Art
                </button>
                <button
                  type="button"
                  id="view-mode-medium"
                  className={`view-tab ${
                    viewMode === "medium" ? "active" : ""
                  }`}
                  onClick={() => setViewMode("medium")}
                >
                  <LayoutGrid size={14} />
                  Medium Cards
                </button>
                <button
                  type="button"
                  id="view-mode-actual"
                  className={`view-tab ${
                    viewMode === "actual" ? "active" : ""
                  }`}
                  onClick={() => setViewMode("actual")}
                >
                  <Maximize2 size={14} />
                  Actual Size
                </button>
              </div>
            </div>
          </div>

          {/* CATEGORY PILLS + ACTUAL SIZE GRID-WIDTH SLIDER */}
          <div className="category-bar">
            <div className="category-pills">
              {(
                [
                  "All",
                  "Creatures",
                  "Instants & Sorceries",
                  "Artifacts & Enchantments",
                  "Planeswalkers",
                  "Lands",
                ] as CategoryFilter[]
              ).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`cat-pill ${
                    categoryFilter === cat ? "active" : ""
                  }`}
                  onClick={() => setCategoryFilter(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {viewMode === "actual" && (
                <div className="width-slider-wrap" id="actual-size-slider-wrap">
                  <SlidersHorizontal size={13} />
                  <span>Card Width: {actualCardWidth}px</span>
                  <input
                    id="actual-size-slider"
                    type="range"
                    min={180}
                    max={320}
                    step={5}
                    value={actualCardWidth}
                    onChange={(e) => setActualCardWidth(Number(e.target.value))}
                  />
                </div>
              )}
              <span
                style={{
                  fontSize: "0.76rem",
                  color: "var(--text-muted)",
                  fontFamily: "var(--font-mono), monospace",
                }}
              >
                Showing {visibleCards.length} of {cards.length} entries
              </span>
            </div>
          </div>

          {/* CARD CHECKLIST BODY */}
          {cards.length === 0 ? (
            <div className="empty-state" style={{ margin: "20px auto" }}>
              <h2>This Decklist is Empty</h2>
              <p>
                Click <strong>Import</strong> above to paste a raw text decklist
                (e.g., <code>1 Sol Ring</code>, <code>3x Swamp</code>).
              </p>
              <button
                type="button"
                className="btn btn-emerald"
                onClick={() => setShowImport(true)}
              >
                <Upload size={15} />
                Paste Raw Decklist
              </button>
            </div>
          ) : visibleCards.length === 0 ? (
            <div
              style={{
                padding: "40px 20px",
                textAlign: "center",
                color: "var(--text-secondary)",
                fontSize: "0.9rem",
              }}
            >
              No cards match the active filter.
              {hideVerified && " (Verified cards are currently hidden.)"}
            </div>
          ) : viewMode === "compact" ? (
            /* ========== VIEW 1: SMALL ART (COMPACT LIST) ========== */
            <div className="compact-list" id="checklist-compact-list">
              {visibleCards.map((card) => {
                const isVerified = card.checkedCount >= card.qty;
                const isPartial =
                  card.checkedCount > 0 && card.checkedCount < card.qty;
                const owners =
                  !isVerified
                    ? crossDeckOwnership[card.name.toLowerCase()] ?? []
                    : [];
                const inCollection = owners.length > 0;
                const displayImg = card.customArt?.imageUri ?? card.imageUri;
                const displayThumb =
                  card.customArt?.artCropUri ??
                  card.artCropUri ??
                  displayImg;
                const setCode = card.customArt?.setCode ?? card.setCode;

                return (
                  <div
                    key={card.id}
                    data-card-name={card.name}
                    className={`compact-row ${
                      isVerified
                        ? "verified"
                        : inCollection
                        ? "in-collection"
                        : ""
                    }`}
                  >
                    {/* Check or qty stepper */}
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 6 }}
                    >
                      <button
                        type="button"
                        className={`card-check-btn ${
                          isVerified ? "checked" : isPartial ? "partial" : ""
                        }`}
                        title={
                          isVerified
                            ? "Mark unverified"
                            : "Mark all copies verified"
                        }
                        onClick={() =>
                          handleSetCheckedCount(
                            card,
                            isVerified ? 0 : card.qty
                          )
                        }
                      >
                        <Check size={14} strokeWidth={3} />
                      </button>

                      {card.qty > 1 && (
                        <div className="qty-stepper">
                          <button
                            type="button"
                            aria-label={`Decrement verified count for ${card.name}`}
                            disabled={card.checkedCount <= 0}
                            onClick={() =>
                              handleSetCheckedCount(card, card.checkedCount - 1)
                            }
                          >
                            <Minus size={11} />
                          </button>
                          <span>
                            {card.checkedCount}/{card.qty}
                          </span>
                          <button
                            type="button"
                            aria-label={`Increment verified count for ${card.name}`}
                            disabled={card.checkedCount >= card.qty}
                            onClick={() =>
                              handleSetCheckedCount(card, card.checkedCount + 1)
                            }
                          >
                            <Plus size={11} />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Small Art Thumbnail with Floating Full-Card Preview */}
                    <div
                      className="compact-art-thumb"
                      onMouseEnter={(e) => {
                        if (!displayImg) return;
                        const pos = positionFloatingBox(
                          e.clientX,
                          e.clientY,
                          245,
                          345
                        );
                        setHoveredCardPreview({
                          imageUri: displayImg,
                          name: card.name,
                          ...pos,
                        });
                      }}
                      onMouseMove={(e) => {
                        if (!displayImg) return;
                        const pos = positionFloatingBox(
                          e.clientX,
                          e.clientY,
                          245,
                          345
                        );
                        setHoveredCardPreview({
                          imageUri: displayImg,
                          name: card.name,
                          ...pos,
                        });
                      }}
                      onMouseLeave={() => setHoveredCardPreview(null)}
                    >
                      {displayThumb && (
                        <img src={displayThumb} alt={card.name} />
                      )}
                    </div>

                    {/* Card Name & Metadata */}
                    <div
                      className="card-name-cell"
                      onMouseEnter={(e) => {
                        if (!displayImg) return;
                        const pos = positionFloatingBox(
                          e.clientX,
                          e.clientY,
                          245,
                          345
                        );
                        setHoveredCardPreview({
                          imageUri: displayImg,
                          name: card.name,
                          ...pos,
                        });
                      }}
                      onMouseLeave={() => setHoveredCardPreview(null)}
                    >
                      <div className="card-name-main">
                        <span
                          style={{
                            color: "var(--text-muted)",
                            fontFamily: "var(--font-mono), monospace",
                            marginRight: 6,
                            fontSize: "0.8rem",
                          }}
                        >
                          {card.qty}x
                        </span>
                        {card.name}
                      </div>
                      <div className="card-name-sub">
                        <span>{card.category}</span>
                        {setCode && (
                          <span
                            className={`set-badge ${
                              card.customArt ? "custom" : ""
                            }`}
                          >
                            {setCode}
                            {card.customArt ? " ★" : ""}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Mana Cost */}
                    <ManaCost manaCost={card.manaCost} />

                    {/* Status or Cross-Deck "In X Deck(s)" Badge with Hover Popover */}
                    <div>
                      {inCollection ? (
                        <span
                          className="in-deck-badge"
                          data-in-collection-badge={card.name}
                          onMouseEnter={(e) => {
                            setHoveredCardPreview(null);
                            const pos = positionFloatingBox(
                              e.clientX,
                              e.clientY,
                              310,
                              190
                            );
                            setHoveredCollection({
                              cardName: card.name,
                              owners,
                              ...pos,
                            });
                          }}
                          onMouseLeave={() => setHoveredCollection(null)}
                        >
                          In {owners.length} Deck{owners.length === 1 ? "" : "s"}
                        </span>
                      ) : isVerified ? (
                        <span className="status-mini in-deck">In Deck</span>
                      ) : isPartial ? (
                        <span className="status-mini partial">
                          Partial ({card.checkedCount}/{card.qty})
                        </span>
                      ) : (
                        <span className="status-mini missing">Missing</span>
                      )}
                    </div>

                    {/* Inline Art & Swap Card Actions */}
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-xs"
                        title="Change Scryfall Printing / Art"
                        onClick={() => setArtTarget(card)}
                      >
                        <Palette size={12} />
                        Art
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs btn-emerald-soft"
                        data-swap-btn={card.name}
                        title={`Swap / Replace ${card.name}`}
                        onClick={() => setSwapTarget(card)}
                      >
                        <ArrowLeftRight size={12} />
                        Swap
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* ========== VIEW 2 & 3: MEDIUM CARDS & ACTUAL CARD SIZE ========== */
            <div
              className={`card-grid ${viewMode === "medium" ? "medium" : ""}`}
              id={
                viewMode === "medium"
                  ? "checklist-medium-grid"
                  : "checklist-actual-grid"
              }
              style={
                viewMode === "actual"
                  ? {
                      gridTemplateColumns: `repeat(auto-fill, minmax(${actualCardWidth}px, 1fr))`,
                    }
                  : undefined
              }
            >
              {visibleCards.map((card) => {
                const isVerified = card.checkedCount >= card.qty;
                const isPartial =
                  card.checkedCount > 0 && card.checkedCount < card.qty;
                const owners = !isVerified
                  ? crossDeckOwnership[card.name.toLowerCase()] ?? []
                  : [];
                const inCollection = owners.length > 0;
                const displayImg = card.customArt?.imageUri ?? card.imageUri;
                const setCode = card.customArt?.setCode ?? card.setCode;

                return (
                  <article
                    key={card.id}
                    data-card-name={card.name}
                    className={`grid-card-tile ${
                      isVerified
                        ? "verified"
                        : inCollection
                        ? "in-collection"
                        : ""
                    }`}
                    onMouseEnter={(e) => {
                      if (!inCollection) return;
                      const pos = positionFloatingBox(
                        e.clientX,
                        e.clientY,
                        310,
                        190
                      );
                      setHoveredCollection({
                        cardName: card.name,
                        owners,
                        ...pos,
                      });
                    }}
                    onMouseLeave={() => {
                      if (inCollection) setHoveredCollection(null);
                    }}
                  >
                    <div
                      className="grid-card-img-wrap"
                      onClick={() =>
                        handleSetCheckedCount(
                          card,
                          isVerified ? 0 : card.qty
                        )
                      }
                      title="Click card to toggle verification"
                    >
                      {displayImg ? (
                        <img src={displayImg} alt={card.name} />
                      ) : (
                        <div
                          style={{
                            height: "100%",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            padding: 12,
                            textAlign: "center",
                            fontSize: "0.85rem",
                            color: "var(--text-secondary)",
                          }}
                        >
                          {card.name}
                        </div>
                      )}

                      <div className="grid-card-badge-overlay">
                        <span
                          className={`grid-qty-pill ${
                            isVerified ? "verified" : ""
                          }`}
                        >
                          {card.checkedCount}/{card.qty}
                        </span>
                        {setCode && (
                          <span
                            className={`set-badge ${
                              card.customArt ? "custom" : ""
                            }`}
                          >
                            {setCode}
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: "0.82rem",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                        title={card.name}
                      >
                        {card.qty}x {card.name}
                      </div>

                      {card.qty > 1 && (
                        <div className="qty-stepper">
                          <button
                            type="button"
                            disabled={card.checkedCount <= 0}
                            onClick={() =>
                              handleSetCheckedCount(card, card.checkedCount - 1)
                            }
                          >
                            <Minus size={10} />
                          </button>
                          <button
                            type="button"
                            disabled={card.checkedCount >= card.qty}
                            onClick={() =>
                              handleSetCheckedCount(card, card.checkedCount + 1)
                            }
                          >
                            <Plus size={10} />
                          </button>
                        </div>
                      )}
                    </div>

                    {inCollection && (
                      <div
                        className="in-deck-badge"
                        style={{ justifyContent: "center" }}
                      >
                        In {owners.length} Deck{owners.length === 1 ? "" : "s"}
                      </div>
                    )}

                    {isPartial && !inCollection && (
                      <span
                        className="status-mini partial"
                        style={{ textAlign: "center" }}
                      >
                        Partial ({card.checkedCount}/{card.qty})
                      </span>
                    )}

                    <div className="grid-card-actions">
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => setArtTarget(card)}
                      >
                        <Palette size={12} />
                        Art
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs btn-emerald-soft"
                        data-swap-btn={card.name}
                        onClick={() => setSwapTarget(card)}
                      >
                        <ArrowLeftRight size={12} />
                        Swap Card
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* STICKY RIGHT-HAND PHYSICAL TRANSFER TASKLIST SIDEBAR */}
        {hasSidebar && (
          <aside className="transfer-sidebar" id="physical-transfer-sidebar">
            <div className="transfer-sidebar-head">
              <h2>
                <ClipboardCheck size={17} style={{ color: "var(--amber)" }} />
                Physical Transfer Tasklist
              </h2>
              <div
                style={{
                  fontSize: "0.77rem",
                  color: "var(--text-secondary)",
                }}
              >
                {completedTasksCount} / {totalTasksCount} physical sleeve
                transfers completed
              </div>
              <div className="progress-track" style={{ marginTop: 8 }}>
                <div
                  className="progress-fill"
                  style={{
                    width: `${
                      totalTasksCount > 0
                        ? Math.round(
                            (completedTasksCount / totalTasksCount) * 100
                          )
                        : 100
                    }%`,
                  }}
                />
              </div>
            </div>

            <div className="transfer-sidebar-body">
              {groupedTransfers.map((group) => (
                <div
                  key={group.donorDeckId}
                  className="donor-group"
                  data-donor-group={group.donorDeckName}
                >
                  <div className="donor-group-head">
                    {group.donorCommanderImage && (
                      <img
                        src={group.donorCommanderImage}
                        alt={group.donorDeckName}
                        className="donor-group-thumb"
                      />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div className="donor-group-title">
                        FROM {group.donorDeckName}
                      </div>
                      <div className="donor-group-sub">
                        Unsleeve ({group.donorSleeveColor}) → Resleeve into{" "}
                        {deck.sleeveColor}
                      </div>
                    </div>
                  </div>

                  <div>
                    {group.tasks.map((task) => {
                      const busy = togglingTaskId === task.id;
                      return (
                        <div
                          key={task.id}
                          role="button"
                          tabIndex={0}
                          data-transfer-task={task.cardName}
                          className={`transfer-task-item ${
                            task.completed ? "done" : ""
                          }`}
                          onClick={() => !busy && handleToggleTransferTask(task)}
                          onKeyDown={(e) => {
                            if (
                              (e.key === "Enter" || e.key === " ") &&
                              !busy
                            ) {
                              e.preventDefault();
                              handleToggleTransferTask(task);
                            }
                          }}
                        >
                          <span
                            className={`card-check-btn ${
                              task.completed ? "checked" : ""
                            }`}
                          >
                            {busy ? (
                              <span
                                className="spinner"
                                style={{ width: 11, height: 11 }}
                              />
                            ) : (
                              <Check size={13} strokeWidth={3} />
                            )}
                          </span>

                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div className="transfer-task-name">
                              {task.qty}x {task.cardName}
                            </div>
                            <div className="transfer-task-steps">
                              {task.completed
                                ? "Transferred & logged in both decks"
                                : `Pull from ${group.donorDeckName} → Sleeve into ${deck.name}`}
                              {task.carriedCustomArt
                                ? ` · Carries ${task.carriedCustomArt.setCode} art`
                                : ""}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="transfer-sidebar-foot">
              <button
                type="button"
                id="confirm-all-activate-btn"
                className="btn btn-emerald"
                style={{ width: "100%", padding: "10px 14px" }}
                disabled={!allTasksTicked || finalizingTransfers}
                onClick={() => handleCompleteAllTransfers("complete")}
              >
                {finalizingTransfers ? (
                  <span className="spinner" />
                ) : (
                  <Check size={16} />
                )}
                CONFIRM ALL & ACTIVATE DECK
              </button>

              <button
                type="button"
                className="btn btn-xs btn-ghost"
                disabled={finalizingTransfers}
                onClick={() => handleCompleteAllTransfers("cancel")}
              >
                Cancel Pending Transfer Plan
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* BOTTOM CARD OWNERSHIP HISTORY LOG */}
      <section className="audit-panel" id="card-ownership-history-log">
        <div
          className="audit-head"
          onClick={() => setAuditExpanded((v) => !v)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setAuditExpanded((v) => !v);
            }
          }}
        >
          <h2>
            <History size={16} style={{ color: "var(--emerald)" }} />
            Card Ownership History Log ({auditLogs.length})
          </h2>
          {auditExpanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </div>

        {auditExpanded && (
          <div className="audit-list">
            {auditLogs.length === 0 ? (
              <div
                style={{
                  padding: 18,
                  color: "var(--text-muted)",
                  fontSize: "0.82rem",
                  background: "var(--bg-surface)",
                }}
              >
                No ownership history recorded yet.
              </div>
            ) : (
              auditLogs.map((entry) => (
                <div key={entry.id} className="audit-row">
                  <span className="audit-time">
                    {formatShortTime(entry.createdAt)}
                  </span>
                  <span className={`audit-tag ${entry.actionType}`}>
                    {entry.actionType.replace("_", " ")}
                  </span>
                  <span style={{ color: "var(--text-primary)" }}>
                    {entry.message}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* FLOATING HOVER FULL CARD PREVIEW (Small Art Mode) */}
      {hoveredCardPreview && (
        <div
          className="floating-card-preview"
          style={{
            left: hoveredCardPreview.x,
            top: hoveredCardPreview.y,
          }}
        >
          <img
            src={hoveredCardPreview.imageUri}
            alt={hoveredCardPreview.name}
          />
        </div>
      )}

      {/* FLOATING CROSS-DECK "IN COLLECTION" POPOVER */}
      {hoveredCollection && (
        <div
          className="floating-popover"
          id="cross-deck-hover-popover"
          style={{
            left: hoveredCollection.x,
            top: hoveredCollection.y,
          }}
        >
          <div className="popover-title">
            Verified Copies of {hoveredCollection.cardName}
          </div>
          <div className="popover-donor-list">
            {hoveredCollection.owners.map((owner) => (
              <div key={owner.deckId} className="popover-donor-item">
                {owner.commanderImage || owner.commanderArtCrop ? (
                  <img
                    src={owner.commanderImage || owner.commanderArtCrop || ""}
                    alt={owner.deckName}
                    className="popover-donor-thumb"
                  />
                ) : (
                  <div className="popover-donor-thumb" />
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: "0.82rem",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {owner.deckName}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 7,
                      marginTop: 4,
                    }}
                  >
                    <span className={`status-pill ${owner.status}`}>
                      <span className="dot" />
                      {owner.status.replace("_", " ")}
                    </span>
                    <span
                      style={{
                        fontFamily: "var(--font-mono), monospace",
                        fontSize: "0.74rem",
                        color: "var(--sky)",
                        fontWeight: 700,
                      }}
                    >
                      {owner.checkedCount}x verified
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODALS */}
      {swapTarget && (
        <SwapCardModal
          deckId={deck.id}
          outgoingCard={swapTarget}
          allDeckCards={cards}
          onClose={() => setSwapTarget(null)}
          onSwapped={async ({ message }) => {
            await loadDeck();
            showToast(message);
          }}
        />
      )}

      {artTarget && (
        <ArtSwapperModal
          deckId={deck.id}
          card={artTarget}
          onClose={() => setArtTarget(null)}
          onSaved={async (updatedCard) => {
            await loadDeck();
            showToast(
              updatedCard.customArt
                ? `Saved ${updatedCard.customArt.setName} printing for ${updatedCard.name}`
                : `Reset artwork for ${updatedCard.name}`
            );
          }}
        />
      )}

      {showAssignCommander && (
        <AssignCommanderModal
          deck={deck}
          cards={cards}
          onClose={() => setShowAssignCommander(false)}
          onAssigned={async (updatedDeck) => {
            await loadDeck();
            showToast(
              `Assigned ${updatedDeck.commanderName || "Commander"} as deck cover!`
            );
          }}
        />
      )}

      {showImport && (
        <ImportDecklistModal
          deckId={deck.id}
          deckName={deck.name}
          onClose={() => setShowImport(false)}
          onImported={async (msg) => {
            await loadDeck();
            showToast(msg);
          }}
        />
      )}

      {showExport && (
        <ExportDecklistModal
          deckName={deck.name}
          commanderName={deck.commanderName}
          cards={cards}
          onClose={() => setShowExport(false)}
        />
      )}

      {conflictAnalysis && (
        <ConflictTreeModal
          analysis={conflictAnalysis}
          onClose={() => setConflictAnalysis(null)}
          onConfirmPlan={handleConfirmTransferPlan}
        />
      )}

      {toast && (
        <div className={`toast-banner ${toast.error ? "error" : ""}`}>
          <span>{toast.msg}</span>
        </div>
      )}
    </main>
  );
}
