"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  GitMerge,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { DeckCard, ScryfallCardMeta } from "@/lib/types";

interface SwapCardModalProps {
  deckId: string;
  outgoingCard: DeckCard;
  allDeckCards: DeckCard[];
  onClose: () => void;
  onSwapped: (result: {
    message: string;
  }) => Promise<void> | void;
}

export function SwapCardModal({
  deckId,
  outgoingCard,
  allDeckCards,
  onClose,
  onSwapped,
}: SwapCardModalProps) {
  const [swapQty, setSwapQty] = useState(1);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedName, setSelectedName] = useState<string>("");
  const [incomingMeta, setIncomingMeta] = useState<ScryfallCardMeta | null>(
    null
  );
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [markVerified, setMarkVerified] = useState(false);
  const [userToggledVerified, setUserToggledVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const outgoingImg = outgoingCard.customArt?.imageUri ?? outgoingCard.imageUri;
  const outgoingSet =
    outgoingCard.customArt?.setCode ?? outgoingCard.setCode ?? "MTG";

  // Check if incoming card already exists in deck
  const existingIncomingCard = useMemo(() => {
    const target = (incomingMeta?.name || selectedName || query)
      .trim()
      .toLowerCase();
    if (!target) return null;
    return (
      allDeckCards.find((c) => c.name.toLowerCase() === target) ?? null
    );
  }, [allDeckCards, incomingMeta, selectedName, query]);

  // Default "Mark replacement card as Verified" to checked if incoming card already exists verified in the deck
  useEffect(() => {
    if (userToggledVerified) return;
    if (existingIncomingCard && existingIncomingCard.checkedCount > 0) {
      setMarkVerified(true);
    } else {
      setMarkVerified(false);
    }
  }, [existingIncomingCard, userToggledVerified]);

  // How many verified copies of outgoing card will return to binder/collection
  const returnedVerifiedCopies = useMemo(() => {
    const remainingQty = outgoingCard.qty - swapQty;
    const remainingChecked = Math.min(outgoingCard.checkedCount, remainingQty);
    return outgoingCard.checkedCount - remainingChecked;
  }, [outgoingCard, swapQty]);

  // Scryfall autocomplete debounce
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || trimmed === selectedName) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/scryfall/autocomplete?q=${encodeURIComponent(trimmed)}`
        );
        if (res.ok) {
          const json = await res.json();
          setSuggestions((json.data ?? []).slice(0, 8));
          setShowDropdown(true);
        }
      } catch {
        setSuggestions([]);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query, selectedName]);

  async function selectSuggestion(cardName: string) {
    setQuery(cardName);
    setSelectedName(cardName);
    setSuggestions([]);
    setShowDropdown(false);
    setError(null);
    setLoadingPreview(true);
    try {
      const res = await fetch(
        `/api/scryfall/named?name=${encodeURIComponent(cardName)}`
      );
      if (res.ok) {
        const json = await res.json();
        setIncomingMeta(json.card ?? null);
      } else {
        setIncomingMeta(null);
      }
    } catch {
      setIncomingMeta(null);
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleConfirmSwap() {
    const finalName = (incomingMeta?.name || selectedName || query).trim();
    if (!finalName) {
      setError("Search and select a replacement card first.");
      return;
    }
    if (finalName.toLowerCase() === outgoingCard.name.toLowerCase()) {
      setError("Replacement card must be different from the outgoing card.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/decks/${deckId}/cards/${outgoingCard.id}/swap`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            incomingCardName: finalName,
            swapQty,
            markIncomingVerified: markVerified,
            incomingMeta,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Swap failed");
        return;
      }
      await onSwapped({
        message:
          json.auditEntry?.message ??
          `Swapped out ${swapQty}x ${outgoingCard.name} for ${swapQty}x ${finalName}`,
      });
      onClose();
    } catch {
      setError("Network error while performing card swap");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box wide swap-accent"
        id="swap-card-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <ArrowLeftRight size={18} style={{ color: "var(--emerald)" }} />
            Swap Card
          </h2>
          <button type="button" className="modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: "grid", gap: 16 }}>
          <div className="swap-columns">
            {/* OUT PANE */}
            <div className="swap-pane">
              <div className="swap-pane-tag">
                <span>OUT — REPLACE {swapQty}x</span>
                <span className="set-badge">{outgoingSet}</span>
              </div>

              <div className="swap-card-frame">
                {outgoingImg ? (
                  <img src={outgoingImg} alt={outgoingCard.name} />
                ) : (
                  <span>{outgoingCard.name}</span>
                )}
              </div>

              <div style={{ textAlign: "center" }}>
                <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>
                  {outgoingCard.name}
                </div>
                <div
                  style={{
                    fontSize: "0.76rem",
                    color: "var(--text-secondary)",
                    marginTop: 2,
                  }}
                >
                  Currently {outgoingCard.qty}x in deck (
                  {outgoingCard.checkedCount}/{outgoingCard.qty} verified)
                </div>
              </div>

              {outgoingCard.qty > 1 && (
                <div>
                  <label className="field-label" htmlFor="swap-qty-select">
                    Quantity to Replace (1 to {outgoingCard.qty})
                  </label>
                  <select
                    id="swap-qty-select"
                    className="select"
                    value={swapQty}
                    onChange={(e) => setSwapQty(Number(e.target.value))}
                  >
                    {Array.from(
                      { length: outgoingCard.qty },
                      (_, i) => i + 1
                    ).map((n) => (
                      <option key={n} value={n}>
                        Replace {n}x{" "}
                        {n === outgoingCard.qty ? "(All copies)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* CENTER ARROW */}
            <div className="swap-center-arrow">
              <ArrowLeftRight size={24} />
            </div>

            {/* IN PANE */}
            <div className="swap-pane incoming">
              <div className="swap-pane-tag">
                <span style={{ color: "var(--emerald)" }}>
                  IN — WITH {swapQty}x
                </span>
                {incomingMeta?.setCode && (
                  <span className="set-badge custom">
                    {incomingMeta.setCode}
                  </span>
                )}
              </div>

              <div className="autocomplete-wrap">
                <div style={{ position: "relative" }}>
                  <Search
                    size={15}
                    style={{
                      position: "absolute",
                      left: 11,
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: "var(--text-muted)",
                    }}
                  />
                  <input
                    id="swap-incoming-search"
                    className="input"
                    style={{ paddingLeft: 34 }}
                    placeholder="Search Scryfall (e.g. Swamp)..."
                    value={query}
                    autoFocus
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSelectedName("");
                      setIncomingMeta(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && suggestions.length > 0) {
                        e.preventDefault();
                        selectSuggestion(suggestions[0]);
                      } else if (e.key === "Enter" && query.trim().length > 0) {
                        e.preventDefault();
                        selectSuggestion(query.trim());
                      }
                    }}
                  />
                </div>

                {showDropdown && suggestions.length > 0 && (
                  <div className="autocomplete-menu" id="swap-autocomplete-menu">
                    <div className="autocomplete-head">
                      <Sparkles size={11} style={{ marginRight: 5 }} />
                      Scryfall Live Suggestions
                    </div>
                    {suggestions.map((name) => (
                      <button
                        key={name}
                        type="button"
                        className="autocomplete-option"
                        onClick={() => selectSuggestion(name)}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="swap-card-frame">
                {loadingPreview ? (
                  <span className="spinner" />
                ) : incomingMeta?.imageUri ? (
                  <img
                    src={incomingMeta.imageUri}
                    alt={incomingMeta.name}
                  />
                ) : (
                  <span style={{ fontSize: "0.8rem" }}>
                    Select a Scryfall card to preview replacement artwork
                  </span>
                )}
              </div>

              <div style={{ textAlign: "center", minHeight: 36 }}>
                {incomingMeta ? (
                  <>
                    <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>
                      {incomingMeta.name}
                    </div>
                    <div
                      style={{
                        fontSize: "0.75rem",
                        color: "var(--text-secondary)",
                        marginTop: 2,
                      }}
                    >
                      {incomingMeta.typeLine || incomingMeta.setName}
                    </div>
                  </>
                ) : (
                  <div
                    style={{
                      fontSize: "0.78rem",
                      color: "var(--text-muted)",
                    }}
                  >
                    Type any MTG card name above
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* SMART MERGE NOTICE */}
          {existingIncomingCard &&
            existingIncomingCard.id !== outgoingCard.id && (
              <div className="alert-banner sky" id="swap-merge-notice">
                <GitMerge size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  <strong>Smart Quantity Merge:</strong>{" "}
                  {existingIncomingCard.qty}x{" "}
                  <strong>{existingIncomingCard.name}</strong> already exists in
                  this deck ({existingIncomingCard.checkedCount}/
                  {existingIncomingCard.qty} verified). Confirming will merge
                  cleanly into{" "}
                  <strong>
                    {existingIncomingCard.qty + swapQty}x{" "}
                    {existingIncomingCard.name}
                  </strong>{" "}
                  instead of creating a duplicate entry.
                </span>
              </div>
            )}

          {/* BINDER RETURN WARNING */}
          {returnedVerifiedCopies > 0 && (
            <div className="alert-banner amber" id="swap-binder-warning">
              <AlertTriangle
                size={16}
                style={{ flexShrink: 0, marginTop: 2 }}
              />
              <span>
                <strong>Returning Verified Card to Collection:</strong>{" "}
                {returnedVerifiedCopies} verified copy(ies) of{" "}
                <strong>{outgoingCard.name}</strong> will be unsleeved and
                returned to your binder/collection.
              </span>
            </div>
          )}

          {/* VERIFICATION CHECKBOX */}
          <label
            htmlFor="swap-mark-verified-checkbox"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 14px",
              borderRadius: "var(--radius-sm)",
              background: "var(--bg-well)",
              border: "1px solid var(--border-subtle)",
              cursor: "pointer",
              fontSize: "0.86rem",
            }}
          >
            <input
              id="swap-mark-verified-checkbox"
              type="checkbox"
              checked={markVerified}
              onChange={(e) => {
                setUserToggledVerified(true);
                setMarkVerified(e.target.checked);
              }}
              style={{ width: 16, height: 16, accentColor: "var(--emerald)" }}
            />
            <span>
              <strong>Mark replacement card as Verified</strong>{" "}
              <span style={{ color: "var(--text-secondary)" }}>
                (immediately mark {swapQty}x incoming copy as physically sleeved
                in this deck)
              </span>
            </span>
          </label>

          {error && <div className="alert-banner danger">{error}</div>}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            id="confirm-card-swap-btn"
            className="btn btn-emerald"
            disabled={submitting || !(incomingMeta?.name || selectedName || query.trim())}
            onClick={handleConfirmSwap}
          >
            {submitting ? <span className="spinner" /> : <Check size={15} />}
            Confirm Card Swap
          </button>
        </div>
      </div>
    </div>
  );
}
