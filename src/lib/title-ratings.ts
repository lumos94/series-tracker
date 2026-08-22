import { useQuery } from '@tanstack/react-query';

import { getTitleRatings, type TitleRatings } from '@/api/omdb';
import { getExternalIds, type MediaType } from '@/api/tmdb';

const DAY_MS = 1000 * 60 * 60 * 24;

const EMPTY: TitleRatings = { imdb: null, rottenTomatoes: null };

/**
 * IMDB + Rotten Tomatoes for a TMDB title, resolved via its IMDB id.
 *
 * Shared by show detail, movie detail and episode detail so the OMDB lookup for a given title
 * happens once and is reused — OMDB's free tier is 1000 requests/day, which is why this is only
 * ever called from a detail screen and never per-item in a grid.
 *
 * Every failure mode (no API key, no IMDB id, no match, a title OMDB has no RT score for)
 * resolves to `null` for that rating rather than throwing — ratings are decorative here.
 */
export function useTitleRatings(id: number, type: MediaType): TitleRatings & { imdbId: string | null } {
  const { data: externalIds } = useQuery({
    queryKey: ['external-ids', type, id],
    queryFn: () => getExternalIds(id, type),
    staleTime: DAY_MS,
  });
  const imdbId = externalIds?.imdb_id ?? null;

  const { data } = useQuery({
    queryKey: ['omdb', 'title', imdbId],
    queryFn: () => getTitleRatings(imdbId!),
    enabled: !!imdbId,
    retry: false,
    staleTime: DAY_MS,
  });

  return { ...(data ?? EMPTY), imdbId };
}
