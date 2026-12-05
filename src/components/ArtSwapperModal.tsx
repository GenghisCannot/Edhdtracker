"use client";

import React, { useEffect, useState } from "react";
import { Palette, RotateCcw, X } from "lucide-react";
import type { CustomArt, DeckCard } from "@/lib/types";

interface ArtSwapperModalProps {
  deckId: string;
  card: DeckCard;
  onClose: () => void;
  onSaved: (updatedCard: DeckCard) => void;
}

export function ArtSwapperModal({
  deckId,
  card,
  onClose,
  onSaved,
}: ArtSwapperModalProps) {
  const [prints, setPrints] = useState<CustomArt[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/scryfall/prints?name=${encodeURIComponent(card.name)}`
        );
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(json.error || "Failed to load printings from Scryfall");
        } else {
          setPrints(json.prints ?? []);
        }
      } catch {
        if (active) setError("Network error querying Scryfall printings");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [card.name]);

  async function saveCustomArt(art: CustomArt | null) {
    setSaving(true);
    try {
      const res = await fetch(`/api/decks/${deckId}/cards/${card.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customArt: art }),
      });
      const json = await res.json();
      if (res.ok && json.card) {
        onSaved(json.card);
        onClose();
      } else {
        setError(json.error || "Failed to save custom printing");
      }
    } catch {
      setError("Network error while saving printing");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box wide"
        id="art-swapper-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Palette size={18} style={{ color: "var(--emerald)" }} />
            Select Printing — {card.name}
          </h2>
          <button type="button" className="modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {loading ? (
            <div
              style={{
                padding: "48px 0",
                textAlign: "center",
                color: "var(--text-secondary)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 10,
              }}
            >
              <span className="spinner" style={{ width: 24, height: 24 }} />
              <span>Fetching all Scryfall printings for {card.name}...</span>
            </div>
          ) : error ? (
            <div className="alert-banner danger">{error}</div>
          ) : prints.length === 0 ? (
            <div style={{ color: "var(--text-secondary)", padding: 24 }}>
              No alternate printings found on Scryfall for this card.
            </div>
          ) : (
            <>
              <div
                style={{
                  fontSize: "0.8rem",
                  color: "var(--text-secondary)",
                  marginBottom: 14,
                }}
              >
                Found {prints.length} printing{prints.length === 1 ? "" : "s"}{" "}
                on Scryfall. Click any art to save it to this deck (and carry it
                over during physical transfers).
              </div>
              <div className="prints-grid">
                {prints.map((p, idx) => {
                  const isActive =
                    card.customArt?.imageUri === p.imageUri ||
                    (!card.customArt && card.imageUri === p.imageUri);
                  return (
                    <button
                      key={`${p.setCode}-${p.collectorNumber ?? idx}`}
                      type="button"
                      disabled={saving}
                      className={`print-option ${isActive ? "active" : ""}`}
                      onClick={() => saveCustomArt(p)}
                    >
                      <img src={p.imageUri} alt={`${card.name} (${p.setCode})`} />
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: "0.76rem",
                          color: "var(--text-primary)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {p.setName}
                      </div>
                      <div
                        style={{
                          fontSize: "0.7rem",
                          color: "var(--text-muted)",
                          fontFamily: "var(--font-mono), monospace",
                        }}
                      >
                        {p.setCode}
                        {p.collectorNumber ? ` #${p.collectorNumber}` : ""}
                        {p.releasedAt ? ` · ${p.releasedAt.slice(0, 4)}` : ""}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="modal-footer">
          {card.customArt && (
            <button
              type="button"
              className="btn"
              disabled={saving}
              onClick={() => saveCustomArt(null)}
            >
              <RotateCcw size={14} />
              Reset to Default Art
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
