"use client";

import React from "react";

interface ManaCostProps {
  manaCost: string | null | undefined;
}

export function ManaCost({ manaCost }: ManaCostProps) {
  if (!manaCost) return null;
  const tokens = Array.from(manaCost.matchAll(/\{([^}]+)\}/g)).map((m) => m[1]);
  if (tokens.length === 0) return null;

  return (
    <span className="mana-cost" aria-label={`Mana cost ${manaCost}`}>
      {tokens.slice(0, 7).map((sym, idx) => {
        const clean = sym.toUpperCase();
        let colorClass = "C";
        if (clean === "W") colorClass = "W";
        else if (clean === "U") colorClass = "U";
        else if (clean === "B") colorClass = "B";
        else if (clean === "R") colorClass = "R";
        else if (clean === "G") colorClass = "G";
        else if (clean.includes("W")) colorClass = "W";
        else if (clean.includes("U")) colorClass = "U";
        else if (clean.includes("B")) colorClass = "B";
        else if (clean.includes("R")) colorClass = "R";
        else if (clean.includes("G")) colorClass = "G";

        return (
          <span key={`${sym}-${idx}`} className={`mana-pip ${colorClass}`}>
            {clean.length > 2 ? clean[0] : clean}
          </span>
        );
      })}
    </span>
  );
}
