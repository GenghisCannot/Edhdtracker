"use client";

import React, { useMemo, useState } from "react";
import { Check, Copy, Download, Upload, X } from "lucide-react";
import {
  formatDecklistExport,
  parseRawDecklist,
  type ExportMode,
} from "@/lib/decklist";
import type { DeckCard } from "@/lib/types";

interface ImportModalProps {
  deckId: string;
  deckName: string;
  onClose: () => void;
  onImported: (msg: string) => Promise<void> | void;
}

export function ImportDecklistModal({
  deckId,
  deckName,
  onClose,
  onImported,
}: ImportModalProps) {
  const [rawText, setRawText] = useState("");
  const [mode, setMode] = useState<"replace" | "merge">("replace");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewParsed = useMemo(() => parseRawDecklist(rawText), [rawText]);
  const totalCopies = useMemo(
    () => previewParsed.reduce((s, c) => s + c.qty, 0),
    [previewParsed]
  );

  async function handleImport() {
    if (previewParsed.length === 0) {
      setError("Paste at least one valid card line (e.g. '1 Sol Ring' or '3x Swamp').");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/decks/${deckId}/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawText, mode }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to import decklist");
        return;
      }
      await onImported(
        `Imported ${json.importedCopies} cards (${json.importedUnique} unique) into ${deckName}.`
      );
      onClose();
    } catch {
      setError("Network error while importing decklist");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box wide"
        id="import-decklist-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Upload size={18} style={{ color: "var(--emerald)" }} />
            Import Raw Text Decklist
          </h2>
          <button type="button" className="modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: "grid", gap: 14 }}>
          <div style={{ fontSize: "0.84rem", color: "var(--text-secondary)" }}>
            Paste Moxfield, Archidekt, or plain-text lines (e.g.{" "}
            <code>1 Sol Ring</code> or <code>3x Swamp</code>). Duplicate names
            are automatically summed, sorted alphabetically, and enriched via
            Scryfall.
          </div>

          <div className="auth-tabs">
            <button
              type="button"
              className={`auth-tab ${mode === "replace" ? "active" : ""}`}
              onClick={() => setMode("replace")}
            >
              Replace Decklist (Keeps Verified Counts for Matching Cards)
            </button>
            <button
              type="button"
              className={`auth-tab ${mode === "merge" ? "active" : ""}`}
              onClick={() => setMode("merge")}
            >
              Append & Merge Quantities
            </button>
          </div>

          <textarea
            id="import-decklist-textarea"
            className="textarea"
            style={{ minHeight: 230 }}
            placeholder={"1 Sol Ring\n1 Arcane Signet\n1 Silent Clearing\n3x Swamp\n1x Rhystic Study"}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
          />

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: "0.78rem",
              color: "var(--text-secondary)",
            }}
          >
            <span>
              Parsed preview: <strong>{previewParsed.length}</strong> unique
              cards, <strong>{totalCopies}</strong> total copies (deduplicated &
              alphabetized)
            </span>
          </div>

          {error && <div className="alert-banner danger">{error}</div>}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            id="confirm-import-btn"
            className="btn btn-emerald"
            disabled={submitting || previewParsed.length === 0}
            onClick={handleImport}
          >
            {submitting ? <span className="spinner" /> : <Upload size={15} />}
            Import {totalCopies > 0 ? `${totalCopies} Cards` : "Decklist"}
          </button>
        </div>
      </div>
    </div>
  );
}

interface ExportModalProps {
  deckName: string;
  commanderName: string | null;
  cards: DeckCard[];
  onClose: () => void;
}

export function ExportDecklistModal({
  deckName,
  commanderName,
  cards,
  onClose,
}: ExportModalProps) {
  const [mode, setMode] = useState<ExportMode>("all_segmented");
  const [copied, setCopied] = useState(false);

  const exportText = useMemo(
    () => formatDecklistExport(cards, mode, deckName, commanderName),
    [cards, mode, deckName, commanderName]
  );

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(exportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback copy
      const el = document.createElement("textarea");
      el.value = exportText;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box wide"
        id="export-decklist-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Download size={18} style={{ color: "var(--sky)" }} />
            Export Decklist
          </h2>
          <button type="button" className="modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: "grid", gap: 14 }}>
          <div
            className="auth-tabs"
            style={{ gridTemplateColumns: "1fr 1fr 1fr" }}
          >
            <button
              type="button"
              id="export-tab-all"
              className={`auth-tab ${mode === "all_segmented" ? "active" : ""}`}
              onClick={() => setMode("all_segmented")}
            >
              All (Segmented)
            </button>
            <button
              type="button"
              id="export-tab-unverified"
              className={`auth-tab ${
                mode === "unverified_only" ? "active" : ""
              }`}
              onClick={() => setMode("unverified_only")}
            >
              Unverified Only
            </button>
            <button
              type="button"
              id="export-tab-verified"
              className={`auth-tab ${mode === "verified_only" ? "active" : ""}`}
              onClick={() => setMode("verified_only")}
            >
              Verified Only
            </button>
          </div>

          <textarea
            readOnly
            className="textarea"
            style={{ minHeight: 260 }}
            value={exportText}
          />
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            id="copy-export-btn"
            className="btn btn-emerald"
            onClick={handleCopy}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? "Copied to Clipboard!" : "Copy to Clipboard"}
          </button>
        </div>
      </div>
    </div>
  );
}
