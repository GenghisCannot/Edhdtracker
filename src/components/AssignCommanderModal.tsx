"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Crown, Search, Sparkles, X } from "lucide-react";
import type { DeckCard, DeckSummary, ScryfallCardMeta } from "@/lib/types";

interface AssignCommanderModalProps {
  deck: DeckSummary;
  cards: DeckCard[];
  onClose: () => void;
  onAssigned: (updatedDeck: DeckSummary) => void;
}

export function AssignCommanderModal({
  deck,
  cards,
  onClose,
  onAssigned,
}: AssignCommanderModalProps) {
  const [tab, setTab] = useState<"deck" | "scryfall">("deck");
  const [deckFilter, setDeckFilter] = useState("");
  const [scryfallQuery, setScryfallQuery] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [previewCard, setPreviewCard] = useState<ScryfallCardMeta | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  const filteredDeckCards = useMemo(() => {
    const q = deckFilter.trim().toLowerCase();
    return cards.filter((c) => !q || c.name.toLowerCase().includes(q));
  }, [cards, deckFilter]);

  useEffect(() => {
    if (tab !== "scryfall" || scryfallQuery.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/scryfall/autocomplete?q=${encodeURIComponent(scryfallQuery)}`
        );
        if (res.ok) {
          const json = await res.json();
          setSuggestions((json.data ?? []).slice(0, 8));
        }
      } catch {
        setSuggestions([]);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [scryfallQuery, tab]);

  async function selectScryfallSuggestion(name: string) {
    setScryfallQuery(name);
    setSuggestions([]);
    setLoadingPreview(true);
    try {
      const res = await fetch(
        `/api/scryfall/named?name=${encodeURIComponent(name)}`
      );
      if (res.ok) {
        const json = await res.json();
        setPreviewCard(json.card ?? null);
      }
    } finally {
      setLoadingPreview(false);
    }
  }

  async function assignCommander(params: {
    commanderName: string;
    commanderArtCrop: string | null;
    commanderImage: string | null;
  }) {
    setSaving(true);
    try {
      const res = await fetch(`/api/decks/${deck.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const json = await res.json();
      if (res.ok && json.deck) {
        onAssigned(json.deck);
        onClose();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box wide"
        id="assign-commander-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Crown size={18} style={{ color: "var(--amber)" }} />
            Assign Commander
          </h2>
          <button type="button" className="modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: "grid", gap: 14 }}>
          <div className="auth-tabs">
            <button
              type="button"
              className={`auth-tab ${tab === "deck" ? "active" : ""}`}
              onClick={() => setTab("deck")}
            >
              Pick From Deck ({cards.length})
            </button>
            <button
              type="button"
              className={`auth-tab ${tab === "scryfall" ? "active" : ""}`}
              onClick={() => setTab("scryfall")}
            >
              Search Scryfall
            </button>
          </div>

          {tab === "deck" ? (
            <>
              <div className="search-wrap" style={{ width: "100%" }}>
                <Search size={15} />
                <input
                  className="input"
                  placeholder="Filter cards in this deck..."
                  value={deckFilter}
                  onChange={(e) => setDeckFilter(e.target.value)}
                />
              </div>
              <div
                style={{
                  maxHeight: 360,
                  overflowY: "auto",
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(195px, 1fr))",
                  gap: 10,
                }}
              >
                {filteredDeckCards.map((c) => {
                  const artCrop = c.customArt?.artCropUri ?? c.artCropUri;
                  const img = c.customArt?.imageUri ?? c.imageUri;
                  const isCurrent =
                    deck.commanderName?.toLowerCase() === c.name.toLowerCase();
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={saving}
                      className={`print-option ${isCurrent ? "active" : ""}`}
                      onClick={() =>
                        assignCommander({
                          commanderName: c.name,
                          commanderArtCrop: artCrop ?? img,
                          commanderImage: img,
                        })
                      }
                    >
                      {artCrop || img ? (
                        <img
                          src={artCrop || img || ""}
                          alt={c.name}
                          style={{ aspectRatio: "16 / 10", objectFit: "cover" }}
                        />
                      ) : null}
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: "0.82rem",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {c.name}
                      </div>
                      <div
                        style={{
                          fontSize: "0.7rem",
                          color: "var(--text-muted)",
                        }}
                      >
                        {isCurrent ? "Current Commander" : c.category}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div style={{ display: "grid", gap: 14 }}>
              <div className="autocomplete-wrap">
                <label className="field-label" htmlFor="cmd-scryfall-search">
                  Search any Magic: The Gathering card
                </label>
                <input
                  id="cmd-scryfall-search"
                  className="input"
                  placeholder="e.g. Atraxa, Grand Unifier"
                  value={scryfallQuery}
                  onChange={(e) => {
                    setScryfallQuery(e.target.value);
                    setPreviewCard(null);
                  }}
                />
                {suggestions.length > 0 && (
                  <div className="autocomplete-menu">
                    <div className="autocomplete-head">
                      <Sparkles size={11} style={{ marginRight: 5 }} />
                      Scryfall
                    </div>
                    {suggestions.map((name) => (
                      <button
                        key={name}
                        type="button"
                        className="autocomplete-option"
                        onClick={() => selectScryfallSuggestion(name)}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {loadingPreview && (
                <div style={{ textAlign: "center", padding: 24 }}>
                  <span className="spinner" />
                </div>
              )}

              {previewCard && (
                <div
                  style={{
                    display: "flex",
                    gap: 16,
                    alignItems: "center",
                    padding: 14,
                    background: "var(--bg-well)",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--emerald-border)",
                  }}
                >
                  {previewCard.imageUri && (
                    <img
                      src={previewCard.imageUri}
                      alt={previewCard.name}
                      style={{ width: 110, borderRadius: 8 }}
                    />
                  )}
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: "1.05rem" }}>
                      {previewCard.name}
                    </div>
                    <div
                      style={{
                        fontSize: "0.82rem",
                        color: "var(--text-secondary)",
                        margin: "4px 0 12px",
                      }}
                    >
                      {previewCard.typeLine}
                    </div>
                    <button
                      type="button"
                      className="btn btn-emerald"
                      disabled={saving}
                      onClick={() =>
                        assignCommander({
                          commanderName: previewCard.name,
                          commanderArtCrop:
                            previewCard.artCropUri ?? previewCard.imageUri,
                          commanderImage: previewCard.imageUri,
                        })
                      }
                    >
                      {saving ? <span className="spinner" /> : <Crown size={14} />}
                      Set as Commander Cover
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
