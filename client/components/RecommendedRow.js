"use client";

import { useEffect, useState } from "react";
import AnimeCard from "@/components/AnimeCard";
import Carousel from "@/components/Carousel";
import { useAuth } from "@/components/AuthProvider";
import { userGet } from "@/lib/api";

// "Recommended for you" on the homepage, for logged-in users only. It renders
// nothing while loading, when logged out, with an empty watchlist, or when the
// recommender is unavailable (the server returns an empty list then).
export default function RecommendedRow() {
  const { user, expire } = useAuth();
  const userId = user?.id;
  const [state, setState] = useState({ userId: null, shows: [] });

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    userGet("/api/recommendations")
      .then((shows) => !cancelled && setState({ userId, shows }))
      .catch((err) => {
        expire(err);
        if (!cancelled) setState({ userId, shows: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [userId, expire]);

  if (!userId || state.userId !== userId || state.shows.length === 0) return null;
  return (
    <Carousel title="Recommended for you">
      {state.shows.map((a) => (
        <AnimeCard key={a.id} anime={a} label={a.reason} />
      ))}
    </Carousel>
  );
}
