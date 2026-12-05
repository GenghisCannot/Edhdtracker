"use client";

import React, { useCallback, useEffect, useState } from "react";
import { TopNav } from "@/components/TopNav";
import { AuthGate } from "@/components/AuthGate";
import { DeckDashboard } from "@/components/DeckDashboard";
import type { DeckSummary, UserProfile } from "@/lib/types";

export default function HomePage() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [decks, setDecks] = useState<DeckSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchDecks = useCallback(async () => {
    const res = await fetch("/api/decks", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setDecks(json.decks ?? []);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        const json = await res.json();
        if (json.user) {
          setUser(json.user);
          await fetchDecks();
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [fetchDecks]);

  async function handleAuthenticated(authedUser: UserProfile) {
    setUser(authedUser);
    await fetchDecks();
  }

  return (
    <>
      <TopNav
        user={user}
        onUserChange={(nextUser) => {
          setUser(nextUser);
          if (!nextUser) setDecks([]);
        }}
      />

      {loading ? (
        <main className="page-container">
          <div
            style={{
              padding: "90px 0",
              textAlign: "center",
              color: "var(--text-secondary)",
            }}
          >
            <span className="spinner" style={{ width: 28, height: 28 }} />
            <div style={{ marginTop: 12 }}>Initializing EDH Deck Tracker...</div>
          </div>
        </main>
      ) : user ? (
        <DeckDashboard initialDecks={decks} onDecksUpdated={setDecks} />
      ) : (
        <AuthGate onAuthenticated={handleAuthenticated} />
      )}
    </>
  );
}
