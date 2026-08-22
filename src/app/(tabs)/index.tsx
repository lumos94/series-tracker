import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator } from 'react-native-paper';

import { CosmicGradientView } from '@/components/cosmic-gradient';
import { HorizontalList } from '@/components/horizontal-list';
import { PosterCard } from '@/components/poster-card';
import { StatusBadge } from '@/components/status-badge';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';
import { backdropUrl, getSeasonDetails, getTrending, getTvDetails, posterUrl, type Episode } from '@/api/tmdb';
import { getFollowedShows, getWatchedShowSummaries, getWatchStats, markEpisodeWatched, type FollowedShow } from '@/db/queries';
import { isUnaired } from '@/lib/format-air-date';
import { computeEpisodeProgress, invalidateWatchState, useWatchedEpisodes } from '@/lib/watch-status';

interface NextEpisode {
  episode: Episode;
  seasonNumber: number;
}

/**
 * The earliest episode that's aired but not watched — not "whatever comes after the furthest
 * point you've reached." Those diverge the moment someone watches out of order (skips a weak
 * season, binges a new one live, etc.): Silo is the case that exposed this, watched solidly
 * through season 3 while season 2 sat at 1/10, all long aired. Anchoring on the highest
 * (season, episode) ever watched found "next after S3E8" — which is S3E9, unaired — and never
 * looked back at season 2's real gap. Walking seasons in order and stopping at the first
 * aired-and-unwatched episode gets both cases right.
 *
 * A season is skipped without a fetch when its watched count already meets its `episode_count` —
 * fully watched, or not yet started airing (`episode_count: 0`) — so a show with many caught-up
 * seasons costs at most one season fetch in the common case.
 */
function useNextEpisode(show: FollowedShow) {
  const watched = useWatchedEpisodes(show.id);
  const queryClient = useQueryClient();

  const { data: tvDetails } = useQuery({ queryKey: ['tv', show.id], queryFn: () => getTvDetails(show.id) });

  const seasons = tvDetails?.seasons.filter((s) => s.season_number > 0) ?? [];
  // Snapshot of watched (season, episode) pairs — part of the query key so a mark-watched
  // elsewhere invalidates this, and it changes shape (not just count) if entries are ever swapped.
  const watchedKey = watched.map((w) => `${w.seasonNumber}.${w.episodeNumber}`).join(',');

  const { data: nextEpisode = null, isFetching } = useQuery({
    queryKey: ['next-episode', show.id, watchedKey, seasons.map((s) => `${s.season_number}:${s.episode_count}`).join(',')],
    queryFn: () => findNextAiredEpisode(queryClient, show.id, seasons, watched),
    enabled: !!tvDetails,
    // Whether an episode counts as "aired" depends on today's date, not just watched state —
    // always refetch on mount/focus so a show reappears the moment its next episode airs.
    staleTime: 0,
  });

  const progress = tvDetails ? computeEpisodeProgress(tvDetails.seasons, watched.length) : 0;

  return {
    nextEpisode,
    progress,
    tvDetails,
    isLoading: !tvDetails || isFetching,
  };
}

async function findNextAiredEpisode(
  queryClient: QueryClient,
  showId: number,
  seasons: { season_number: number; episode_count: number }[],
  watched: { seasonNumber: number; episodeNumber: number }[],
): Promise<NextEpisode | null> {
  const isWatched = (seasonNumber: number, episodeNumber: number) =>
    watched.some((w) => w.seasonNumber === seasonNumber && w.episodeNumber === episodeNumber);
  const watchedCountBySeason: Record<number, number> = {};
  for (const w of watched) watchedCountBySeason[w.seasonNumber] = (watchedCountBySeason[w.seasonNumber] ?? 0) + 1;

  for (const season of [...seasons].sort((a, b) => a.season_number - b.season_number)) {
    // Fully watched (or nothing released yet, episode_count 0) — no need to fetch this season.
    if ((watchedCountBySeason[season.season_number] ?? 0) >= season.episode_count) continue;

    const details = await queryClient.fetchQuery({
      queryKey: ['season', showId, season.season_number],
      queryFn: () => getSeasonDetails(showId, season.season_number),
    });
    const episode = details.episodes.find((e) => !isWatched(season.season_number, e.episode_number) && !isUnaired(e.air_date));
    if (episode) return { episode, seasonNumber: season.season_number };
  }

  return null;
}

function Hero({ show }: { show: FollowedShow }) {
  const { nextEpisode, progress, tvDetails, isLoading } = useNextEpisode(show);
  const backdrop = backdropUrl(tvDetails?.backdrop_path ?? null, 'w780');
  // useNextEpisode only ever returns an already-aired episode, so a hit here is always watchable now.
  const watchHref = nextEpisode
    ? ({
        pathname: '/episode/[tvId]/[season]/[episode]',
        params: { tvId: String(show.id), season: String(nextEpisode!.seasonNumber), episode: String(nextEpisode!.episode.episode_number) },
      } as const)
    : ({ pathname: '/show/[id]', params: { id: String(show.id) } } as const);

  return (
    <View style={styles.hero}>
      {backdrop && <Image source={{ uri: backdrop }} style={StyleSheet.absoluteFill} contentFit="cover" />}
      <View style={styles.heroScrim} />
      <View style={styles.heroContent}>
        <StatusBadge status="watching" style={styles.heroBadge} />
        <ThemedText type="title" numberOfLines={2}>
          {show.name}
        </ThemedText>
        {tvDetails?.overview ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={2} style={styles.heroOverview}>
            {tvDetails.overview}
          </ThemedText>
        ) : null}

        <View style={styles.heroActions}>
          <Link href={watchHref} asChild>
            <Pressable style={styles.watchButton}>
              <Ionicons name="play" size={16} color={Colors.dark.primaryForeground} />
              <ThemedText type="smallBold" style={{ color: Colors.dark.primaryForeground }}>
                {isLoading || !nextEpisode ? 'Watch' : `Watch S${nextEpisode.seasonNumber} E${nextEpisode.episode.episode_number}`}
              </ThemedText>
            </Pressable>
          </Link>
          <View style={styles.laterButton}>
            <Ionicons name="time-outline" size={16} color={Colors.dark.text} />
            <ThemedText type="smallBold">Later</ThemedText>
          </View>
        </View>

        <View style={styles.progressRow}>
          <ThemedText type="small" themeColor="textSecondary">
            Progress
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {progress}%
          </ThemedText>
        </View>
        <View style={styles.progressTrack}>
          <CosmicGradientView style={[styles.progressFill, { width: `${progress}%` }]} />
        </View>
      </View>
    </View>
  );
}

function ForYouTeaser() {
  return (
    <Link href="/for-you" asChild>
      <Pressable style={styles.teaser}>
        <View style={styles.teaserRow}>
          <View style={styles.teaserIcon}>
            <Ionicons name="sparkles" size={20} color={Colors.dark.primary} />
          </View>
          <View style={styles.teaserText}>
            <ThemedText type="smallBold">Smart picks for you</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Based on your watch history
            </ThemedText>
          </View>
        </View>
        <View style={styles.teaserAction}>
          <ThemedText type="smallBold" style={{ color: Colors.dark.primaryForeground }}>
            Explore
          </ThemedText>
          <Ionicons name="chevron-forward" size={14} color={Colors.dark.primaryForeground} />
        </View>
      </Pressable>
    </Link>
  );
}

function StatsTeaser() {
  const { data: stats } = useQuery({ queryKey: ['watch-stats'], queryFn: () => getWatchStats() });

  return (
    <Link href="/stats" asChild>
      <Pressable style={styles.statsTeaser}>
        <View style={styles.statsTeaserRow}>
          <View>
            <ThemedText type="small" themeColor="textSecondary">
              All time
            </ThemedText>
            <ThemedText type="subtitle">{stats?.episodesWatched ?? 0} episodes</ThemedText>
          </View>
          <View style={styles.statsTeaserLink}>
            <ThemedText type="smallBold">Stats</ThemedText>
            <Ionicons name="chevron-forward" size={14} color={Colors.dark.text} />
          </View>
        </View>
        <View style={styles.statsTeaserFooter}>
          <ThemedText type="small" themeColor="textSecondary">
            {stats?.showsFollowed ?? 0} following · {stats?.moviesWatched ?? 0} movies watched
          </ThemedText>
        </View>
      </Pressable>
    </Link>
  );
}

export default function HomeScreen() {
  const queryClient = useQueryClient();

  const { data: shows = [] } = useQuery({ queryKey: ['followed-shows'], queryFn: () => getFollowedShows() });
  const { data: trending } = useQuery({ queryKey: ['trending'], queryFn: () => getTrending() });
  // Same key Discover's watched-title filter uses, so a mark-watched anywhere keeps this in sync.
  const { data: watchedShows = [] } = useQuery({ queryKey: ['watched-shows'], queryFn: getWatchedShowSummaries });

  useFocusEffect(
    useCallback(() => {
      queryClient.invalidateQueries({ queryKey: ['followed-shows'] });
      queryClient.invalidateQueries({ queryKey: ['watch-stats'] });
      queryClient.invalidateQueries({ queryKey: ['watched-shows'] });
    }, [queryClient]),
  );

  // The show you're actually watching, not whichever you happened to tap "Follow" on most
  // recently — those diverged the moment two shows got followed back-to-back but only one had
  // real watch activity. `watchedShows` is already ordered by most recent watch, so the first
  // entry that's still followed is the one to feature. A followed show with zero watched episodes
  // yet (just discovered, nothing watched) falls back to most-recently-followed, so Hero never
  // goes empty while `shows` is non-empty.
  const heroShow = useMemo(() => {
    const followedIds = new Set(shows.map((s) => s.id));
    const mostRecentlyWatchedId = watchedShows.find((w) => followedIds.has(w.showId))?.showId;
    return (mostRecentlyWatchedId != null ? shows.find((s) => s.id === mostRecentlyWatchedId) : undefined) ?? shows[0];
  }, [shows, watchedShows]);

  // Each UpNextRow reports whether it has an aired, unwatched episode once its data resolves, so
  // the section can show a single "caught up" message instead of an empty list when none do.
  const [upNextStatus, setUpNextStatus] = useState<Record<number, boolean>>({});
  const handleUpNextResolved = useCallback((showId: number, hasAiredEpisode: boolean) => {
    setUpNextStatus((prev) => (prev[showId] === hasAiredEpisode ? prev : { ...prev, [showId]: hasAiredEpisode }));
  }, []);
  const allUpNextResolved = shows.every((show) => upNextStatus[show.id] !== undefined);
  const anyUpNext = shows.some((show) => upNextStatus[show.id]);
  const allCaughtUp = shows.length > 0 && allUpNextResolved && !anyUpNext;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {heroShow ? (
            <Hero show={heroShow} />
          ) : (
            <View style={styles.emptyHero}>
              <ThemedText type="title">Welcome</ThemedText>
              <ThemedText type="default" themeColor="textSecondary">
                Follow a show from Discover to see it here.
              </ThemedText>
            </View>
          )}

          {shows.length > 0 && (
            <View style={styles.upNextSection}>
              <View style={styles.upNextHeader}>
                <ThemedText type="subtitle">Up Next</ThemedText>
                <Link href="/watchlist" asChild>
                  <Pressable>
                    <ThemedText type="linkPrimary">See all</ThemedText>
                  </Pressable>
                </Link>
              </View>
              {allCaughtUp ? (
                <View style={styles.upNextEmpty}>
                  <ThemedText type="small" themeColor="textSecondary">
                    You&apos;re all caught up.
                  </ThemedText>
                </View>
              ) : (
                <View style={styles.upNextList}>
                  {shows.map((show) => (
                    <UpNextRow key={show.id} show={show} onResolved={handleUpNextResolved} />
                  ))}
                </View>
              )}
            </View>
          )}

          <View style={styles.teaserWrap}>
            <ForYouTeaser />
          </View>

          {trending && (
            <>
              <HorizontalList title="Trending Shows" action={{ label: 'Discover', href: '/discover' }}>
                {trending.shows.slice(0, 6).map((show) => (
                  <PosterCard key={show.id} id={show.id} type="tv" title={show.title} posterPath={show.poster_path} size="md" />
                ))}
              </HorizontalList>
              <HorizontalList title="Trending Movies" action={{ label: 'Discover', href: '/discover' }}>
                {trending.movies.slice(0, 6).map((movie) => (
                  <PosterCard key={movie.id} id={movie.id} type="movie" title={movie.title} posterPath={movie.poster_path} size="md" />
                ))}
              </HorizontalList>
            </>
          )}

          <View style={styles.teaserWrap}>
            <StatsTeaser />
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function UpNextRow({ show, onResolved }: { show: FollowedShow; onResolved: (showId: number, hasAiredEpisode: boolean) => void }) {
  const queryClient = useQueryClient();
  const { nextEpisode, isLoading } = useNextEpisode(show);
  const poster = posterUrl(show.posterPath, 'w185');

  // Up Next only ever shows an episode you can watch right now — a "Next: … in N days" countdown
  // row doesn't belong here, since there's nothing to do with it yet. A show with nothing aired
  // and unwatched simply drops out of the list until its next episode actually airs.
  // (useNextEpisode only ever returns an already-aired episode, so this is just "is there one".)
  const aired = !!nextEpisode;

  useEffect(() => {
    if (isLoading) return;
    // Defer to a macrotask: when data resolves from a warm cache, isLoading can already be
    // false on first render, and calling the parent's setter in that same initial commit
    // (before the parent has finished mounting) trips React's "hasn't mounted yet" warning.
    const timer = setTimeout(() => onResolved(show.id, aired), 0);
    return () => clearTimeout(timer);
  }, [isLoading, aired, show.id, onResolved]);

  if (isLoading) {
    return (
      <View style={styles.upNextRow}>
        <ActivityIndicator />
      </View>
    );
  }

  if (!aired) {
    // Nothing aired to mark watched — caught up (or the next episode hasn't aired yet), not "up next."
    return null;
  }

  const subtitle = `S${nextEpisode!.seasonNumber}E${nextEpisode!.episode.episode_number} · ${nextEpisode!.episode.name}`;

  function markWatched() {
    if (!nextEpisode) return;
    markEpisodeWatched(show.id, nextEpisode.seasonNumber, nextEpisode.episode.episode_number, nextEpisode.episode.runtime);
    invalidateWatchState(queryClient, show.id);
  }

  return (
    <Link href={{ pathname: '/show/[id]', params: { id: String(show.id) } } as const} asChild>
      <Pressable style={styles.upNextRow}>
        {poster ? (
          <Image source={{ uri: poster }} style={styles.upNextPoster} contentFit="cover" />
        ) : (
          <View style={styles.upNextPoster} />
        )}
        <View style={styles.upNextText}>
          <ThemedText type="smallBold" numberOfLines={1}>
            {show.name}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {subtitle}
          </ThemedText>
        </View>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            markWatched();
          }}
          hitSlop={8}
          style={styles.upNextCheck}>
          <Ionicons name="checkmark" size={18} color={Colors.dark.textSecondary} />
        </Pressable>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: Spacing.six,
  },
  hero: {
    height: 380,
    width: '100%',
    overflow: 'hidden',
  },
  heroScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(5, 5, 10, 0.55)',
  },
  heroContent: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: Spacing.four,
    gap: Spacing.two,
  },
  heroBadge: {
    marginBottom: Spacing.one,
  },
  heroOverview: {
    maxWidth: 280,
  },
  heroActions: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  watchButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    backgroundColor: Colors.dark.primary,
    borderRadius: 999,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two + 2,
  },
  laterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Spacing.three,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
    marginTop: Spacing.one,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  emptyHero: {
    padding: Spacing.four,
    gap: Spacing.two,
  },
  upNextSection: {
    marginTop: Spacing.four,
  },
  upNextHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    marginBottom: Spacing.two + 2,
  },
  upNextList: {
    paddingHorizontal: Spacing.four,
    gap: Spacing.two,
  },
  upNextEmpty: {
    marginHorizontal: Spacing.four,
    borderRadius: Spacing.three,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: Colors.dark.cosmicSurface,
    padding: Spacing.three,
    alignItems: 'center',
  },
  upNextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Spacing.three,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: Colors.dark.cosmicSurface,
    padding: Spacing.two + 2,
    minHeight: 80,
  },
  upNextPoster: {
    width: 56,
    height: 80,
    borderRadius: Spacing.two,
    backgroundColor: Colors.dark.cosmicElevated,
  },
  upNextText: {
    flex: 1,
    gap: 2,
  },
  upNextCheck: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'rgba(163, 163, 184, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  teaserWrap: {
    paddingHorizontal: Spacing.four,
    marginTop: Spacing.one,
  },
  teaser: {
    borderRadius: Spacing.three,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.2)',
    backgroundColor: 'rgba(139, 92, 246, 0.08)',
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  teaserRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flex: 1,
  },
  teaserIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(139, 92, 246, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  teaserText: {
    flex: 1,
  },
  teaserAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.dark.primary,
    borderRadius: 999,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: Spacing.one + 2,
  },
  statsTeaser: {
    borderRadius: Spacing.three,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: Colors.dark.cosmicSurface,
    padding: Spacing.three,
  },
  statsTeaserRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statsTeaserLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statsTeaserFooter: {
    marginTop: Spacing.two,
  },
});
