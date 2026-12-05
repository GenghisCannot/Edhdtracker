"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { TopNav } from "@/components/TopNav";
import { DeckDetailView } from "@/components/DeckDetailView";
import type { UserProfile } from "@/lib/types";

export default function DeckPage() {
  const params = useParams<{ id: string }>();
  const deckId = typeof params?.id === "string" ? params.id : "";
  const [user, setUser] = useState<UserProfile | null>(null);
  const [deckTitle, setDeckTitle] = useState<string>("");

  useEffect(() => {
    (async () => {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setUser(json.user ?? null);
      }
    })();
  }, []);

  return (
    <>
      <TopNav
        user={user}
        deckTitle={deckTitle}
        onUserChange={(nextUser) => {
          setUser(nextUser);
          if (!nextUser) window.location.href = "/";
        }}
      />
      {deckId && (
        <DeckDetailView deckId={deckId} onDeckTitleLoaded={setDeckTitle} />
      )}
    </>
  );
}
