import type { QueryClient } from '@tanstack/react-query';

import { getSeasonDetails, getTvDetails } from '@/api/tmdb';
import { getWatchedEpisodesForShow, markEpisodesWatched, type EpisodeEntry } from '@/db/queries';
import { isUnaired } from '@/lib/format-air-date';

function fetchSeason(queryClient: QueryClient, tvId: number, seasonNumber: number) {
  return queryClient.fetchQuery({
    queryKey: ['season', tvId, seasonNumber],
    queryFn: () => getSeasonDetails(tvId, seasonNumber),
  });
}

function fetchTv(queryClient: QueryClient, tvId: number) {
  return queryClient.fetchQuery({ queryKey: ['tv', tvId], queryFn: () => getTvDetails(tvId) });
}

function watchedChecker(tvId: number) {
  const watched = getWatchedEpisodesForShow(tvId);
  return (seasonNumber: number, episodeNumber: number) =>
    watched.some((w) => w.seasonNumber === seasonNumber && w.episodeNumber === episodeNumber);
}

/** Unwatched, already-aired episodes strictly before (season, episode) — earlier seasons in full,
 *  plus earlier episodes in the target season. Unaired episodes are excluded even if they fall
 *  before the target, same reasoning as `getUnwatchedEpisodesInSeason`. */
export async function getUnwatchedEpisodesBefore(
  queryClient: QueryClient,
  tvId: number,
  targetSeasonNumber: number,
  targetEpisodeNumber: number,
): Promise<EpisodeEntry[]> {
  const tv = await fetchTv(queryClient, tvId);
  const isWatched = watchedChecker(tvId);
  const entries: EpisodeEntry[] = [];

  const priorSeasonNumbers = tv.seasons
    .map((s) => s.season_number)
    .filter((n) => n > 0 && n < targetSeasonNumber)
    .sort((a, b) => a - b);

  for (const seasonNumber of priorSeasonNumbers) {
    const season = await fetchSeason(queryClient, tvId, seasonNumber);
    for (const episode of season.episodes) {
      if (!isWatched(seasonNumber, episode.episode_number) && !isUnaired(episode.air_date)) {
        entries.push({ seasonNumber, episodeNumber: episode.episode_number, runtimeMinutes: episode.runtime });
      }
    }
  }

  const targetSeason = await fetchSeason(queryClient, tvId, targetSeasonNumber);
  for (const episode of targetSeason.episodes) {
    if (
      episode.episode_number < targetEpisodeNumber &&
      !isWatched(targetSeasonNumber, episode.episode_number) &&
      !isUnaired(episode.air_date)
    ) {
      entries.push({ seasonNumber: targetSeasonNumber, episodeNumber: episode.episode_number, runtimeMinutes: episode.runtime });
    }
  }

  return entries;
}

/** Every unwatched, already-aired episode in one season. Fetches the season if it isn't in
 *  cache, so this works from a collapsed season row that has never been opened. Excludes unaired
 *  episodes — TMDB lists a season's full episode roster, future air dates included, the moment
 *  it's scheduled, so without this a "mark season watched" on a currently-airing season would
 *  silently mark episodes watched before they exist. */
export async function getUnwatchedEpisodesInSeason(
  queryClient: QueryClient,
  tvId: number,
  seasonNumber: number,
): Promise<EpisodeEntry[]> {
  const season = await fetchSeason(queryClient, tvId, seasonNumber);
  const isWatched = watchedChecker(tvId);
  return season.episodes
    .filter((episode) => !isWatched(seasonNumber, episode.episode_number) && !isUnaired(episode.air_date))
    .map((episode) => ({ seasonNumber, episodeNumber: episode.episode_number, runtimeMinutes: episode.runtime }));
}

/** Every unwatched, already-aired episode across the whole series. Same unaired guard as
 *  `getUnwatchedEpisodesInSeason` — see there for why. */
export async function getAllUnwatchedEpisodes(queryClient: QueryClient, tvId: number): Promise<EpisodeEntry[]> {
  const tv = await fetchTv(queryClient, tvId);
  const isWatched = watchedChecker(tvId);
  const entries: EpisodeEntry[] = [];

  const seasonNumbers = tv.seasons.map((s) => s.season_number).filter((n) => n > 0);

  for (const seasonNumber of seasonNumbers) {
    const season = await fetchSeason(queryClient, tvId, seasonNumber);
    for (const episode of season.episodes) {
      if (!isWatched(seasonNumber, episode.episode_number) && !isUnaired(episode.air_date)) {
        entries.push({ seasonNumber, episodeNumber: episode.episode_number, runtimeMinutes: episode.runtime });
      }
    }
  }

  return entries;
}

export async function markEntireShowWatched(queryClient: QueryClient, tvId: number): Promise<void> {
  const entries = await getAllUnwatchedEpisodes(queryClient, tvId);
  if (entries.length === 0) return;
  markEpisodesWatched(tvId, entries);
}
