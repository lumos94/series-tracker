import { useQueries, useQuery, type QueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { MediaType } from '@/api/tmdb';
import { followShow, getWatchedEpisodesForShow, getWatchedMovies, getWatchedShowSummaries, isShowFollowed } from '@/db/queries';

/** `tbc` = every released episode watched, but the show is still running and more are coming. */
export type WatchStatus = 'watching' | 'completed' | 'tbc' | 'planned' | 'dropped';

/**
 * `getWatchedEpisodesForShow` is a synchronous SQLite read, not a React state or prop —
 * calling it directly in a render body is invisible to React's dependency tracking, so a
 * re-render triggered by something else can silently reuse a stale result. Routing it
 * through useQuery (keyed under 'watched-episodes' like the rest of the app) makes it a
 * proper reactive value that `invalidateQueries({ queryKey: ['watched-episodes', showId] })`
 * actually refreshes.
 */
export function useWatchedEpisodes(showId: number): { seasonNumber: number; episodeNumber: number }[] {
  const { data = [] } = useQuery({
    queryKey: ['watched-episodes', showId, 'all'],
    queryFn: () => getWatchedEpisodesForShow(showId),
  });
  return data;
}

export function useWatchedEpisodeCounts(showIds: number[]): number[] {
  const results = useQueries({
    queries: showIds.map((showId) => ({
      queryKey: ['watched-episodes', showId, 'all'],
      queryFn: () => getWatchedEpisodesForShow(showId),
    })),
  });
  return results.map((r) => r.data?.length ?? 0);
}

/** The `${type}-${id}` key a title is identified by in Discover's grid and `watchedTitleKey`'s set. */
export function watchedTitleKey(type: MediaType, id: number): string {
  return `${type}-${id}`;
}

/**
 * Every title the user has already watched: watched movies, plus any series with at least one
 * watched episode. Deliberately *any* episode rather than "finished" — knowing a series is
 * finished needs its TMDB episode total, which Discover's grid doesn't have and shouldn't fetch
 * per poster, and a show you've started isn't one you need to discover either.
 *
 * Both reads go through useQuery under the same keys `invalidateWatchState` already invalidates,
 * so marking something watched removes it from Discover without a reload.
 */
export function useWatchedTitleKeys(): Set<string> {
  const { data: movies = [] } = useQuery({ queryKey: ['watched-movies'], queryFn: getWatchedMovies });
  const { data: shows = [] } = useQuery({ queryKey: ['watched-shows'], queryFn: getWatchedShowSummaries });

  return useMemo(
    () =>
      new Set([
        ...movies.map((movie) => watchedTitleKey('movie', movie.id)),
        ...shows.map((show) => watchedTitleKey('tv', show.showId)),
      ]),
    [movies, shows],
  );
}

/**
 * Our data model doesn't track an explicit per-title status (no "dropped" concept) —
 * status is derived from follow/watch state. A show is "watching" while followed with partial
 * progress, and "planned" when it's only on the watchlist. Once every released episode is
 * watched it splits on whether the show itself is over: a finished show is "completed", while
 * one still in production is "tbc" — you're caught up, but there's more coming.
 */
export function deriveShowStatus(params: {
  followed: boolean;
  watchlisted: boolean;
  watchedCount: number;
  totalEpisodes: number;
  /** From `isShowFinished(tvDetails)`. Defaults to treating the show as over, so callers without
   *  TMDB production data keep the old completed/watching behavior. */
  finished?: boolean;
}): WatchStatus | undefined {
  if (params.followed) {
    const caughtUp = params.totalEpisodes > 0 && params.watchedCount >= params.totalEpisodes;
    if (!caughtUp) return 'watching';
    return params.finished ?? true ? 'completed' : 'tbc';
  }
  if (params.watchlisted) return 'planned';
  return undefined;
}

export function deriveMovieStatus(params: { watched: boolean; watchlisted: boolean }): WatchStatus | undefined {
  if (params.watched) return 'completed';
  if (params.watchlisted) return 'planned';
  return undefined;
}

export function computeEpisodeProgress(seasons: { season_number: number; episode_count: number }[], watchedCount: number): number {
  const total = seasons.filter((s) => s.season_number > 0).reduce((sum, s) => sum + s.episode_count, 0);
  return total > 0 ? Math.min(100, Math.round((watchedCount / total) * 100)) : 0;
}

/** Marking any episode watched implies intent to track the show — auto-follow if it isn't already. */
export function ensureShowFollowed(queryClient: QueryClient, show: { id: number; name: string; posterPath: string | null }) {
  if (isShowFollowed(show.id)) return;
  followShow(show);
  queryClient.invalidateQueries({ queryKey: ['is-followed', show.id] });
  queryClient.invalidateQueries({ queryKey: ['followed-shows'] });
}

/** Shared invalidation after any mark-watched/unwatched write, so Show Detail, Episode Detail, and Home stay in sync. */
export function invalidateWatchState(queryClient: QueryClient, showId: number) {
  queryClient.invalidateQueries({ queryKey: ['watched-episodes', showId] });
  queryClient.invalidateQueries({ queryKey: ['followed-shows'] });
  queryClient.invalidateQueries({ queryKey: ['watched-shows'] });
  queryClient.invalidateQueries({ queryKey: ['watch-stats'] });
}
