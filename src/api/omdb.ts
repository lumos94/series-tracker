const API_KEY = process.env.EXPO_PUBLIC_OMDB_API_KEY;
const BASE_URL = 'https://www.omdbapi.com/';

interface OmdbRating {
  Source: string;
  Value: string;
}

interface RawOmdbResponse {
  Response: 'True' | 'False';
  imdbRating?: string;
  Ratings?: OmdbRating[];
}

async function omdbFetch(params: Record<string, string>): Promise<RawOmdbResponse> {
  if (!API_KEY) {
    throw new Error('Missing EXPO_PUBLIC_OMDB_API_KEY. Add it to .env.local.');
  }

  const query = new URLSearchParams({ apikey: API_KEY, ...params });
  const response = await fetch(`${BASE_URL}?${query.toString()}`);

  if (!response.ok) {
    throw new Error(`OMDB request failed (${response.status})`);
  }

  return response.json() as Promise<RawOmdbResponse>;
}

/** OMDB's per-episode data is IMDB-only in practice — Rotten Tomatoes almost never appears at episode level. */
export async function getEpisodeImdbRating(
  seriesImdbId: string,
  season: number,
  episode: number,
): Promise<string | null> {
  const data = await omdbFetch({ i: seriesImdbId, Season: String(season), Episode: String(episode) });
  if (data.Response === 'False') return null;
  return data.imdbRating && data.imdbRating !== 'N/A' ? data.imdbRating : null;
}

export interface TitleRatings {
  imdb: string | null;
  rottenTomatoes: string | null;
}

/**
 * Title-level IMDB + Rotten Tomatoes, for a movie or a whole series.
 *
 * Heads-up on coverage: OMDB carries Rotten Tomatoes for essentially every movie, but almost
 * never for a series (Breaking Bad is one of the rare ones — Game of Thrones, Stranger Things,
 * Friends and most others come back IMDB-only). A missing RT score on a show is expected data,
 * not a failure, so callers should omit the badge rather than render a permanent "—".
 *
 * For TV this doubles as the series-level RT lookup reused across every episode of that show —
 * episode-level RT effectively doesn't exist in OMDB.
 */
export async function getTitleRatings(imdbId: string): Promise<TitleRatings> {
  const data = await omdbFetch({ i: imdbId });
  if (data.Response === 'False') return { imdb: null, rottenTomatoes: null };
  return {
    imdb: data.imdbRating && data.imdbRating !== 'N/A' ? data.imdbRating : null,
    rottenTomatoes: data.Ratings?.find((r) => r.Source === 'Rotten Tomatoes')?.Value ?? null,
  };
}
