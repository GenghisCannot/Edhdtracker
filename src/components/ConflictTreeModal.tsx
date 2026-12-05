"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  ShieldCheck,
  Star,
  X,
} from "lucide-react";
import type { ConflictAnalysisResponse } from "@/lib/types";

interface ConflictTreeModalProps {
  analysis: ConflictAnalysisResponse;
  onClose: () => void;
  onConfirmPlan: (
    assignments: Array<{ cardName: string; donorDeckId: string; qty: number }>
  ) => Promise<void>;
}

interface SvgPathSpec {
  id: string;
  d: string;
  stroke: string;
  dashed?: boolean;
  opacity: number;
}

export function ConflictTreeModal({
  analysis,
  onClose,
  onConfirmPlan,
}: ConflictTreeModalProps) {
  const singleDeckMatches = useMemo(
    () => analysis.donorStrategies.filter((d) => d.isSingleDeckMatch),
    [analysis.donorStrategies]
  );
  const splitCandidates = useMemo(
    () => analysis.donorStrategies.filter((d) => !d.isSingleDeckMatch),
    [analysis.donorStrategies]
  );

  const primarySingleMatch = singleDeckMatches[0] ?? null;

  // XOR Mode:
  // - "single": auto-selected 100% single-deck match (when one exists)
  // - "split": XOR manual override -> 100% match dims to INTACT (PLAYABLE), user selects split donor deck(s)
  const [mode, setMode] = useState<"single" | "split">(
    primarySingleMatch ? "single" : "split"
  );
  const [selectedSingleId, setSelectedSingleId] = useState<string | null>(
    primarySingleMatch?.deckId ?? null
  );
  const [selectedSplitIds, setSelectedSplitIds] = useState<string[]>(() => {
    if (primarySingleMatch) return [];
    // If no single-deck match exists, greedily pre-select donors to cover all conflicts
    const chosen: string[] = [];
    const covered = new Set<string>();
    for (const s of analysis.donorStrategies) {
      const addsNew = s.coveredCardNames.some((n) => !covered.has(n));
      if (addsNew) {
        chosen.push(s.deckId);
        s.coveredCardNames.forEach((n) => covered.add(n));
      }
    }
    return chosen;
  });

  const [submitting, setSubmitting] = useState(false);

  // Refs for dynamic SVG Bezier connectors
  const stageRef = useRef<HTMLDivElement | null>(null);
  const destRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const donorRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [paths, setPaths] = useState<SvgPathSpec[]>([]);

  const activeDonorIds = useMemo(() => {
    if (mode === "single" && selectedSingleId) return [selectedSingleId];
    return selectedSplitIds;
  }, [mode, selectedSingleId, selectedSplitIds]);

  // Compute concrete card-to-donor transfer assignments based on currently selected donor deck(s)
  const { assignments, cardAssignmentsMap, coveredCopies } = useMemo(() => {
    const activeSet = new Set(activeDonorIds);
    const list: Array<{
      cardName: string;
      donorDeckId: string;
      donorDeckName: string;
      qty: number;
    }> = [];
    const byCard: Record<
      string,
      Array<{ donorDeckId: string; donorDeckName: string; qty: number }>
    > = {};
    let totalCovered = 0;

    for (const conflict of analysis.conflicts) {
      let remaining = conflict.neededQty;
      // Order donors by active selection order (preferring INACTIVE or higher coverage)
      const eligible = conflict.donors
        .filter((d) => activeSet.has(d.deckId))
        .sort((a, b) => {
          const idxA = activeDonorIds.indexOf(a.deckId);
          const idxB = activeDonorIds.indexOf(b.deckId);
          return idxA - idxB;
        });

      byCard[conflict.cardName] = [];
      for (const donor of eligible) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, donor.availableQty);
        if (take > 0) {
          list.push({
            cardName: conflict.cardName,
            donorDeckId: donor.deckId,
            donorDeckName: donor.deckName,
            qty: take,
          });
          byCard[conflict.cardName].push({
            donorDeckId: donor.deckId,
            donorDeckName: donor.deckName,
            qty: take,
          });
          remaining -= take;
          totalCovered += take;
        }
      }
    }

    return {
      assignments: list,
      cardAssignmentsMap: byCard,
      coveredCopies: totalCovered,
    };
  }, [analysis.conflicts, activeDonorIds]);

  const splitCoveragePct =
    analysis.totalConflictCopies > 0
      ? Math.round((coveredCopies / analysis.totalConflictCopies) * 100)
      : 100;

  // XOR click handler for a 100% single-deck match card
  function handleClickSingleMatch(deckId: string) {
    if (mode === "single" && selectedSingleId === deckId && splitCandidates.length > 0) {
      // Toggle to keep this deck INTACT -> auto-select split donors!
      setMode("split");
      const autoSplit: string[] = [];
      const covered = new Set<string>();
      for (const s of splitCandidates) {
        if (s.coveredCardNames.some((n) => !covered.has(n))) {
          autoSplit.push(s.deckId);
          s.coveredCardNames.forEach((n) => covered.add(n));
        }
      }
      setSelectedSplitIds(autoSplit.length > 0 ? autoSplit : [splitCandidates[0].deckId]);
      return;
    }
    setMode("single");
    setSelectedSingleId(deckId);
  }

  // XOR click handler for an alternative / split donor card below the OR divider
  function handleClickSplitDonor(deckId: string) {
    if (mode === "single") {
      // XOR override! Dim the 100% match to INTACT (PLAYABLE) and switch to split mode with this donor
      setMode("split");
      setSelectedSplitIds([deckId]);
      return;
    }
    setSelectedSplitIds((prev) => {
      if (prev.includes(deckId)) {
        return prev.filter((id) => id !== deckId);
      }
      return [...prev, deckId];
    });
  }

  // Recompute live SVG Bezier connector curves whenever selection or layout changes
  const computeConnectors = useCallback(() => {
    const stage = stageRef.current;
    const destEl = destRef.current;
    if (!stage || !destEl) return;

    const stageRect = stage.getBoundingClientRect();
    const destRect = destEl.getBoundingClientRect();
    const startX = destRect.right - stageRect.left;
    const startY = destRect.top + destRect.height * 0.48 - stageRect.top;

    const nextPaths: SvgPathSpec[] = [];

    for (const conflict of analysis.conflicts) {
      const cardEl = cardRefs.current[conflict.cardName];
      if (!cardEl) continue;
      const cardRect = cardEl.getBoundingClientRect();
      const cardLeftX = cardRect.left - stageRect.left;
      const cardRightX = cardRect.right - stageRect.left;
      const cardMidY = cardRect.top + cardRect.height / 2 - stageRect.top;

      const assigned = cardAssignmentsMap[conflict.cardName] ?? [];
      const isCovered =
        assigned.reduce((s, a) => s + a.qty, 0) >= conflict.neededQty;

      // Curve 1: Destination Deck -> Conflict Card
      const c1x = startX + (cardLeftX - startX) * 0.55;
      nextPaths.push({
        id: `dest-${conflict.cardName}`,
        d: `M ${startX} ${startY} C ${c1x} ${startY}, ${c1x} ${cardMidY}, ${cardLeftX} ${cardMidY}`,
        stroke: isCovered ? "#4ade80" : "#f59e0b",
        dashed: !isCovered,
        opacity: isCovered ? 0.85 : 0.65,
      });

      // Curve 2: Conflict Card -> Assigned Donor Deck(s)
      for (const a of assigned) {
        const donorEl = donorRefs.current[a.donorDeckId];
        if (!donorEl) continue;
        const donorRect = donorEl.getBoundingClientRect();
        const donorLeftX = donorRect.left - stageRect.left;
        const donorMidY = donorRect.top + donorRect.height / 2 - stageRect.top;
        const c2x = cardRightX + (donorLeftX - cardRightX) * 0.5;
        nextPaths.push({
          id: `donor-${conflict.cardName}-${a.donorDeckId}`,
          d: `M ${cardRightX} ${cardMidY} C ${c2x} ${cardMidY}, ${c2x} ${donorMidY}, ${donorLeftX} ${donorMidY}`,
          stroke: mode === "single" ? "#4ade80" : "#38bdf8",
          opacity: 0.9,
        });
      }
    }

    setPaths(nextPaths);
  }, [analysis.conflicts, cardAssignmentsMap, mode]);

  useLayoutEffect(() => {
    computeConnectors();
    const raf = requestAnimationFrame(computeConnectors);
    return () => cancelAnimationFrame(raf);
  }, [computeConnectors, activeDonorIds]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const ro = new ResizeObserver(() => computeConnectors());
    ro.observe(stage);
    window.addEventListener("resize", computeConnectors);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", computeConnectors);
    };
  }, [computeConnectors]);

  async function handleSubmit() {
    if (assignments.length === 0) return;
    setSubmitting(true);
    try {
      await onConfirmPlan(
        assignments.map((a) => ({
          cardName: a.cardName,
          donorDeckId: a.donorDeckId,
          qty: a.qty,
        }))
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box xl"
        id="conflict-tree-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2
              style={{
                color: "var(--amber)",
                display: "flex",
                alignItems: "center",
                gap: 9,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
              }}
            >
              <GitBranch size={19} />
              Activate {analysis.deckName}
            </h2>
            <div
              style={{
                fontSize: "0.8rem",
                color: "var(--text-secondary)",
                marginTop: 2,
              }}
            >
              Resolving Card Dependencies & Cross-Deck Conflict Tree (
              {analysis.totalConflictCards} shared staple
              {analysis.totalConflictCards === 1 ? "" : "s"} found)
            </div>
          </div>
          <button type="button" className="modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="conflict-tree-stage" ref={stageRef}>
            {/* LIVE SVG BEZIER CONNECTORS */}
            <svg className="conflict-svg-layer" aria-hidden="true">
              <defs>
                <filter id="glow-line">
                  <feGaussianBlur stdDeviation="2.2" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              {paths.map((p) => (
                <path
                  key={p.id}
                  d={p.d}
                  fill="none"
                  stroke={p.stroke}
                  strokeWidth={2.2}
                  strokeDasharray={p.dashed ? "5 5" : undefined}
                  strokeOpacity={p.opacity}
                  filter="url(#glow-line)"
                />
              ))}
            </svg>

            {/* COLUMN 1: DESTINATION DECK */}
            <div className="conflict-col">
              <div className="conflict-col-title">Destination Deck</div>
              <div className="dest-deck-node" ref={destRef}>
                {analysis.commanderImage || analysis.commanderArtCrop ? (
                  <img
                    src={
                      analysis.commanderImage || analysis.commanderArtCrop || ""
                    }
                    alt={analysis.deckName}
                  />
                ) : (
                  <div
                    style={{
                      height: 180,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "var(--text-muted)",
                    }}
                  >
                    {analysis.deckName}
                  </div>
                )}

                <span
                  className="status-pill SWAP_PENDING"
                  style={{ marginBottom: 8 }}
                >
                  <span className="dot" />
                  PENDING ACTIVATION
                </span>

                <div style={{ fontWeight: 700, fontSize: "0.96rem" }}>
                  {analysis.deckName}
                </div>
                <div
                  style={{
                    fontSize: "0.78rem",
                    color: "var(--text-secondary)",
                    marginTop: 4,
                    fontFamily: "var(--font-mono), monospace",
                  }}
                >
                  Verified: {analysis.verifiedCards} /{" "}
                  {analysis.totalCards || 100}
                </div>
              </div>
            </div>

            {/* COLUMN 2: CONFLICT CARDS */}
            <div className="conflict-col">
              <div className="conflict-col-title">
                {analysis.totalConflictCards} Conflict Card
                {analysis.totalConflictCards === 1 ? "" : "s"}
              </div>
              {analysis.conflicts.map((conflict) => {
                const assigned = cardAssignmentsMap[conflict.cardName] ?? [];
                const coveredQty = assigned.reduce((s, a) => s + a.qty, 0);
                const isCovered = coveredQty >= conflict.neededQty;

                return (
                  <div
                    key={conflict.cardName}
                    ref={(el) => {
                      cardRefs.current[conflict.cardName] = el;
                    }}
                    className={`conflict-card-node ${
                      isCovered ? "covered" : "uncovered"
                    }`}
                  >
                    {conflict.imageUri ? (
                      <img
                        src={conflict.imageUri}
                        alt={conflict.cardName}
                        className="conflict-card-thumb"
                      />
                    ) : (
                      <div className="conflict-card-thumb" />
                    )}

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: "0.86rem",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {conflict.neededQty}x {conflict.cardName}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          marginTop: 3,
                          flexWrap: "wrap",
                        }}
                      >
                        <span className="set-badge">
                          {conflict.customArt?.setCode ??
                            conflict.setCode ??
                            "MTG"}
                        </span>
                        {isCovered ? (
                          <span
                            style={{
                              fontSize: "0.72rem",
                              color:
                                mode === "single"
                                  ? "var(--emerald)"
                                  : "var(--sky)",
                              fontWeight: 600,
                            }}
                          >
                            From {assigned.map((a) => a.donorDeckName).join(" + ")}
                          </span>
                        ) : (
                          <span
                            style={{
                              fontSize: "0.72rem",
                              color: "var(--amber)",
                            }}
                          >
                            Select a donor deck →
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* COLUMN 3: DONOR STRATEGIES & XOR MANUAL OVERRIDE */}
            <div className="conflict-col">
              <div className="conflict-col-title">
                Donor Strategies & XOR Override
              </div>

              {/* Pinned 100% Single-Deck Match(es) */}
              {singleDeckMatches.map((donor) => {
                const isSelected =
                  mode === "single" && selectedSingleId === donor.deckId;
                const isIntactDimmed = mode === "split";

                return (
                  <button
                    key={donor.deckId}
                    type="button"
                    ref={(el) => {
                      donorRefs.current[donor.deckId] = el;
                    }}
                    data-donor-id={donor.deckId}
                    data-single-match="true"
                    className={`donor-strategy-card ${
                      isSelected ? "selected" : ""
                    } ${isIntactDimmed ? "dimmed" : ""}`}
                    onClick={() => handleClickSingleMatch(donor.deckId)}
                  >
                    <div className="donor-strategy-banner">
                      {donor.commanderArtCrop || donor.commanderImage ? (
                        <img
                          src={
                            donor.commanderArtCrop ||
                            donor.commanderImage ||
                            ""
                          }
                          alt={donor.deckName}
                        />
                      ) : null}
                      <div
                        style={{
                          position: "absolute",
                          top: 8,
                          left: 10,
                          right: 10,
                          zIndex: 2,
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        {isIntactDimmed ? (
                          <span className="intact-badge">
                            <ShieldCheck size={11} />
                            INTACT (PLAYABLE)
                          </span>
                        ) : (
                          <span className="match-star-badge">
                            <Star size={11} fill="currentColor" />
                            100% SINGLE-DECK MATCH
                          </span>
                        )}
                        <span
                          style={{
                            fontFamily: "var(--font-mono), monospace",
                            fontSize: "0.74rem",
                            fontWeight: 700,
                            color: isIntactDimmed
                              ? "var(--text-secondary)"
                              : "var(--emerald)",
                            background: "rgba(10,13,13,0.8)",
                            padding: "2px 6px",
                            borderRadius: 5,
                          }}
                        >
                          {donor.coveragePct}%
                        </span>
                      </div>
                    </div>

                    <div className="donor-strategy-body">
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span style={{ fontWeight: 700, fontSize: "0.88rem" }}>
                          {donor.deckName}
                        </span>
                        <span className={`status-pill ${donor.status}`}>
                          <span className="dot" />
                          {donor.status.replace("_", " ")}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: "0.74rem",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {isIntactDimmed
                          ? "Protected for game night — click to switch back to 1-deck cannibalization"
                          : `Covers all ${donor.coveredCopies}/${donor.totalConflictCopies} conflict copies · Sleeve: ${donor.sleeveColor}`}
                      </div>
                    </div>
                  </button>
                );
              })}

              {/* OR DIVIDER between 100% Single-Deck Match and Split Options */}
              {singleDeckMatches.length > 0 && splitCandidates.length > 0 && (
                <div className="divider-line" style={{ margin: "2px 0" }}>
                  OR — XOR MULTI-DECK SPLIT
                </div>
              )}

              {/* Split / Alternative Donor Decks */}
              {splitCandidates.map((donor) => {
                const isSelected =
                  mode === "split" && selectedSplitIds.includes(donor.deckId);
                const isDimmed = mode === "single";

                return (
                  <button
                    key={donor.deckId}
                    type="button"
                    ref={(el) => {
                      donorRefs.current[donor.deckId] = el;
                    }}
                    data-donor-id={donor.deckId}
                    data-split-donor="true"
                    className={`donor-strategy-card ${
                      isSelected ? "selected" : ""
                    } ${isDimmed ? "dimmed" : ""}`}
                    onClick={() => handleClickSplitDonor(donor.deckId)}
                  >
                    <div className="donor-strategy-banner">
                      {donor.commanderArtCrop || donor.commanderImage ? (
                        <img
                          src={
                            donor.commanderArtCrop ||
                            donor.commanderImage ||
                            ""
                          }
                          alt={donor.deckName}
                        />
                      ) : null}
                      <div
                        style={{
                          position: "absolute",
                          top: 8,
                          left: 10,
                          right: 10,
                          zIndex: 2,
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <span
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: 700,
                            letterSpacing: "0.05em",
                            textTransform: "uppercase",
                            padding: "2px 7px",
                            borderRadius: 999,
                            background: isSelected
                              ? "rgba(56, 189, 248, 0.22)"
                              : "rgba(10,13,13,0.75)",
                            color: isSelected
                              ? "var(--sky)"
                              : "var(--text-secondary)",
                            border: isSelected
                              ? "1px solid var(--sky-border)"
                              : "1px solid var(--border-subtle)",
                          }}
                        >
                          {isSelected ? "SELECTED SPLIT DONOR" : "SPLIT DONOR OPTION"}
                        </span>
                        <span
                          style={{
                            fontFamily: "var(--font-mono), monospace",
                            fontSize: "0.74rem",
                            fontWeight: 700,
                            color: "var(--sky)",
                            background: "rgba(10,13,13,0.8)",
                            padding: "2px 6px",
                            borderRadius: 5,
                          }}
                        >
                          {donor.coveragePct}%
                        </span>
                      </div>
                    </div>

                    <div className="donor-strategy-body">
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span style={{ fontWeight: 700, fontSize: "0.86rem" }}>
                          {donor.deckName}
                        </span>
                        <span className={`status-pill ${donor.status}`}>
                          <span className="dot" />
                          {donor.status.replace("_", " ")}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: "0.74rem",
                          color: "var(--text-secondary)",
                        }}
                      >
                        Supplies {donor.coveredCopies}/
                        {donor.totalConflictCopies} ({donor.coveredCardNames.join(", ")})
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* LIVE COVERAGE SUMMARY BAR */}
          <div
            className={`alert-banner ${
              splitCoveragePct === 100 ? "emerald" : "amber"
            }`}
            style={{ marginTop: 14, alignItems: "center" }}
            id="conflict-coverage-summary"
          >
            {splitCoveragePct === 100 ? (
              <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
            ) : (
              <AlertTriangle size={17} style={{ flexShrink: 0 }} />
            )}
            <span>
              <strong>
                Transfer Coverage: {coveredCopies} /{" "}
                {analysis.totalConflictCopies} ({splitCoveragePct}%)
              </strong>{" "}
              from {activeDonorIds.length} donor deck
              {activeDonorIds.length === 1 ? "" : "s"}.{" "}
              {mode === "split" && primarySingleMatch
                ? `XOR Override Active: ${primarySingleMatch.deckName} stays INTACT (PLAYABLE).`
                : null}
              {splitCoveragePct < 100
                ? " Select additional split donor decks above to cover remaining conflict cards, or proceed with partial transfer."
                : " Confirming will deactivate selected donor deck(s) and open your Physical Transfer Tasklist."}
            </span>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            id="confirm-transfer-plan-btn"
            className="btn btn-amber"
            disabled={submitting || assignments.length === 0}
            onClick={handleSubmit}
          >
            {submitting ? <span className="spinner" /> : <GitBranch size={15} />}
            Confirm Transfer Plan ({coveredCopies} Cards)
          </button>
        </div>
      </div>
    </div>
  );
}
