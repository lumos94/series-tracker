import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator } from 'react-native-paper';

import { BottomSheet } from '@/components/bottom-sheet';
import { EpisodeRow } from '@/components/episode-row';
import { ProgressRing } from '@/components/progress-ring';
import { RatingBadges } from '@/components/rating-badges';
import { StatusBadge } from '@/components/status-badge';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';
import { backdropUrl, getSeasonDetails, getTvDetails, isShowFinished, posterUrl, type Season } from '@/api/tmdb';
import {
  addToWatchlist,
  followShow,
  getWatchedEpisodeNumbers,
  getWatchedEpisodesForShow,
  isInWatchlist,
  isShowFollowed,
  markEpisodesWatched,
  markEpisodeUnwatched,
  markEpisodeWatched,
  markSeasonUnwatched,
  removeFromWatchlist,
  unfollowShow,
} from '@/db/queries';
import { useTitleRatings } from '@/lib/title-ratings';
import { computeEpisodeProgress, deriveShowStatus, ensureShowFollowed, invalidateWatchState, useWatchedEpisodes } from '@/lib/watch-status';
import { formatYearRange } from '@/lib/format-air-date';
import { getUnwatchedEpisodesBefore, getUnwatchedEpisodesInSeason, markEntireShowWatched } from '@/lib/watch-actions';

/** What the "earlier episodes unwatched" sheet is confirming — a single episode, or a whole season. */
type ConfirmTarget =
  | { kind: 'episode'; episodeNumber: number; runtimeMinutes: number | null }
  | { kind: 'season'; seasonNumber: number };

/** Cheap, sync heuristic (no network) for whether any episode before (targetSeason, targetEpisode) is still unwatched. */
function hasUnwatchedPrior(
  watched: { seasonNumber: number; episodeNumber: number }[],
  allSeasons: Season[],
  targetSeasonNumber: number,
  targetEpisodeNumber: number,
): boolean {
  for (const s of allSeasons) {
    if (s.season_number > 0 && s.season_number < targetSeasonNumber) {
      const watchedCount = watched.filter((w) => w.seasonNumber === s.season_number).length;
      if (watchedCount < s.episode_count) return true;
    }
  }
  for (let episodeNumber = 1; episodeNumber < targetEpisodeNumber; episodeNumber++) {
    if (!watched.some((w) => w.seasonNumber === targetSeasonNumber && w.episodeNumber === episodeNumber)) return true;
  }
  return false;
}

export default function ShowDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tvId = Number(id);
  const router = useRouter();
  const queryClient = useQueryClient();
  /** Every season starts folded, and only one opens at a time — a show like One Piece has 20+
   *  seasons, and each open season means another TMDB season fetch plus hundreds of rows of
   *  scroll. Folded by default also keeps the whole season list visible without scrolling. */
  const [expandedSeason, setExpandedSeason] = useState<number | null>(null);
  const [confirmSheet, setConfirmSheet] = useState<ConfirmTarget | null>(null);

  const { data, isLoading, isError } = useQuery({ queryKey: ['tv', tvId], queryFn: () => getTvDetails(tvId) });
  const { data: followed = false } = useQuery({ queryKey: ['is-followed', tvId], queryFn: () => isShowFollowed(tvId) });
  const { data: watchlisted = false } = useQuery({ queryKey: ['is-watchlisted', 'tv', tvId], queryFn: () => isInWatchlist(tvId, 'tv') });

  const seasons = data?.seasons.filter((s) => s.season_number > 0) ?? [];

  const { data: seasonData, isFetching: isFetchingSeason } = useQuery({
    queryKey: ['season', tvId, expandedSeason],
    queryFn: () => getSeasonDetails(tvId, expandedSeason!),
    enabled: expandedSeason != null,
  });

  const { data: watchedNumbers = [] } = useQuery({
    queryKey: ['watched-episodes', tvId, expandedSeason],
    queryFn: () => getWatchedEpisodeNumbers(tvId, expandedSeason!),
    enabled: expandedSeason != null,
  });

  const watchedEpisodes = useWatchedEpisodes(tvId);
  const watchedCount = watchedEpisodes.length;
  const ratings = useTitleRatings(tvId, 'tv');

  /** Per-season watched tallies for the collapsed rows, derived from the show-wide watch list
   *  so a closed season never costs a TMDB fetch. */
  const watchedBySeason = useMemo(() => {
    const counts: Record<number, number> = {};
    for (const episode of watchedEpisodes) {
      counts[episode.seasonNumber] = (counts[episode.seasonNumber] ?? 0) + 1;
    }
    return counts;
  }, [watchedEpisodes]);

  function toggleFollow() {
    if (!data) return;
    if (followed) unfollowShow(tvId);
    else followShow({ id: tvId, name: data.name, posterPath: data.poster_path });
    queryClient.invalidateQueries({ queryKey: ['is-followed', tvId] });
    queryClient.invalidateQueries({ queryKey: ['followed-shows'] });
  }

  function toggleWatchlist() {
    if (!data) return;
    if (watchlisted) removeFromWatchlist(tvId, 'tv');
    else addToWatchlist({ tmdbId: tvId, mediaType: 'tv', title: data.name, posterPath: data.poster_path });
    queryClient.invalidateQueries({ queryKey: ['is-watchlisted', 'tv', tvId] });
    queryClient.invalidateQueries({ queryKey: ['watchlist'] });
  }

  function markSingleEpisodeWatched(episodeNumber: number, runtimeMinutes: number | null) {
    if (!data || expandedSeason == null) return;
    ensureShowFollowed(queryClient, { id: tvId, name: data.name, posterPath: data.poster_path });
    markEpisodeWatched(tvId, expandedSeason, episodeNumber, runtimeMinutes);
    invalidateWatchState(queryClient, tvId);
  }

  async function markWithPriorEpisodes(episodeNumber: number, runtimeMinutes: number | null) {
    if (!data || expandedSeason == null) return;
    ensureShowFollowed(queryClient, { id: tvId, name: data.name, posterPath: data.poster_path });
    const priorEntries = await getUnwatchedEpisodesBefore(queryClient, tvId, expandedSeason, episodeNumber);
    markEpisodesWatched(tvId, [...priorEntries, { seasonNumber: expandedSeason, episodeNumber, runtimeMinutes }]);
    invalidateWatchState(queryClient, tvId);
  }

  function toggleEpisode(episodeNumber: number) {
    if (expandedSeason == null) return;

    if (watchedNumbers.includes(episodeNumber)) {
      markEpisodeUnwatched(tvId, expandedSeason, episodeNumber);
      invalidateWatchState(queryClient, tvId);
      return;
    }

    const runtimeMinutes = seasonData?.episodes.find((e) => e.episode_number === episodeNumber)?.runtime ?? null;
    const watched = getWatchedEpisodesForShow(tvId);

    if (hasUnwatchedPrior(watched, seasons, expandedSeason, episodeNumber)) {
      setConfirmSheet({ kind: 'episode', episodeNumber, runtimeMinutes });
      return;
    }
    markSingleEpisodeWatched(episodeNumber, runtimeMinutes);
  }

  const markSeasonMutation = useMutation({
    mutationFn: async ({ seasonNumber, includePrior }: { seasonNumber: number; includePrior: boolean }) => {
      if (data) ensureShowFollowed(queryClient, { id: tvId, name: data.name, posterPath: data.poster_path });
      const prior = includePrior ? await getUnwatchedEpisodesBefore(queryClient, tvId, seasonNumber, 1) : [];
      const own = await getUnwatchedEpisodesInSeason(queryClient, tvId, seasonNumber);
      const entries = [...prior, ...own];
      if (entries.length > 0) markEpisodesWatched(tvId, entries);
    },
    onSuccess: () => invalidateWatchState(queryClient, tvId),
    onError: (error: Error) => Alert.alert("Couldn't mark season watched", error.message),
  });

  /**
   * Whole-season toggle on the season row. Mirrors `toggleEpisode`: unmarking is immediate, and
   * marking asks about earlier unwatched episodes first — "before season N" being everything in
   * seasons 1..N-1, which is exactly `getUnwatchedEpisodesBefore(…, N, 1)`.
   */
  function toggleSeason(seasonNumber: number, episodeCount: number, complete: boolean) {
    if (complete) {
      markSeasonUnwatched(tvId, seasonNumber);
      invalidateWatchState(queryClient, tvId);
      return;
    }
    if (episodeCount === 0) return;

    if (hasUnwatchedPrior(getWatchedEpisodesForShow(tvId), seasons, seasonNumber, 1)) {
      setConfirmSheet({ kind: 'season', seasonNumber });
      return;
    }
    markSeasonMutation.mutate({ seasonNumber, includePrior: false });
  }

  const markShowWatchedMutation = useMutation({
    mutationFn: () => {
      if (data) ensureShowFollowed(queryClient, { id: tvId, name: data.name, posterPath: data.poster_path });
      return markEntireShowWatched(queryClient, tvId);
    },
    onSuccess: () => invalidateWatchState(queryClient, tvId),
    onError: (error: Error) => Alert.alert("Couldn't mark watched", error.message),
  });

  if (isLoading) {
    return (
      <ThemedView style={styles.centered}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  if (isError || !data) {
    return (
      <ThemedView style={styles.centered}>
        <ThemedText themeColor="textSecondary">Couldn&apos;t load this show.</ThemedText>
      </ThemedView>
    );
  }

  const backdrop = backdropUrl(data.backdrop_path, 'w780');
  const poster = posterUrl(data.poster_path);
  const totalEpisodes = seasons.reduce((sum, s) => sum + s.episode_count, 0);
  const progress = computeEpisodeProgress(data.seasons, watchedCount);
  const finished = isShowFinished(data);
  const status = deriveShowStatus({ followed, watchlisted, watchedCount, totalEpisodes, finished });
  const yearRange = formatYearRange(data.first_air_date, data.last_air_date, finished);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.backdropWrap}>
            {backdrop && <Image source={{ uri: backdrop }} style={StyleSheet.absoluteFill} contentFit="cover" />}
            <View style={styles.backdropScrim} />
          </View>

          <View style={styles.headerRow}>
            {poster ? <Image source={{ uri: poster }} style={styles.poster} contentFit="cover" /> : <View style={styles.poster} />}
            <View style={styles.headerText}>
              {status && <StatusBadge status={status} style={styles.statusBadge} />}
              <ThemedText type="subtitle">{data.name}</ThemedText>
              <View style={styles.metaRow}>
                {yearRange && (
                  <ThemedText type="small" themeColor="textSecondary">
                    {yearRange} ·{' '}
                  </ThemedText>
                )}
                <ThemedText type="small" themeColor="textSecondary">
                  {seasons.length} season{seasons.length === 1 ? '' : 's'}
                </ThemedText>
              </View>
            </View>
          </View>

          <RatingBadges
            tmdb={data.vote_average}
            imdb={ratings.imdb}
            rottenTomatoes={ratings.rottenTomatoes}
            style={styles.ratingBadges}
          />

          <View style={styles.actionRow}>
            <Pressable onPress={toggleFollow} style={[styles.primaryButton, followed && styles.primaryButtonActive]}>
              <ThemedText type="smallBold" style={{ color: Colors.dark.primaryForeground }}>
                {followed ? 'Following' : 'Follow'}
              </ThemedText>
            </Pressable>
            <Pressable onPress={toggleWatchlist} style={styles.iconButton}>
              <Ionicons name={watchlisted ? 'bookmark' : 'bookmark-outline'} size={18} color={Colors.dark.text} />
            </Pressable>
          </View>

          <ThemedText type="default" themeColor="textSecondary" style={styles.overview}>
            {data.overview}
          </ThemedText>

          {data.genres.length > 0 && (
            <View style={styles.genreRow}>
              {data.genres.slice(0, 4).map((genre) => (
                <View key={genre.id} style={styles.genreChip}>
                  <ThemedText type="small">{genre.name}</ThemedText>
                </View>
              ))}
            </View>
          )}

          <View style={styles.progressCard}>
            <ProgressRing progress={progress} size="md" />
            <View>
              <ThemedText type="smallBold">
                {watchedCount} / {totalEpisodes} episodes
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {progress >= 100 ? 'All caught up!' : `${Math.max(0, totalEpisodes - watchedCount)} left to watch`}
              </ThemedText>
            </View>
          </View>

          <View style={styles.seasonsHeadingRow}>
            <ThemedText type="subtitle">Episodes</ThemedText>
            <Pressable
              disabled={markShowWatchedMutation.isPending}
              onPress={() => markShowWatchedMutation.mutate()}
              style={styles.textButton}>
              {markShowWatchedMutation.isPending ? (
                <ActivityIndicator size="small" />
              ) : (
                <ThemedText type="linkPrimary">Mark all watched</ThemedText>
              )}
            </Pressable>
          </View>

          <View style={styles.seasonList}>
            {seasons.map((season) => {
              const expanded = expandedSeason === season.season_number;
              const seasonWatched = Math.min(watchedBySeason[season.season_number] ?? 0, season.episode_count);
              const seasonComplete = season.episode_count > 0 && seasonWatched >= season.episode_count;
              const seasonPending =
                markSeasonMutation.isPending && markSeasonMutation.variables?.seasonNumber === season.season_number;

              return (
                <View key={season.id} style={[styles.seasonCard, expanded && styles.seasonCardExpanded]}>
                  <Pressable
                    onPress={() => setExpandedSeason(expanded ? null : season.season_number)}
                    style={styles.seasonHeader}>
                    <Ionicons
                      name={expanded ? 'chevron-down' : 'chevron-forward'}
                      size={16}
                      color={Colors.dark.textSecondary}
                    />
                    <View style={styles.seasonHeaderText}>
                      <ThemedText type="smallBold">{season.name}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {seasonWatched} / {season.episode_count} watched
                      </ThemedText>
                    </View>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        toggleSeason(season.season_number, season.episode_count, seasonComplete);
                      }}
                      disabled={seasonPending}
                      hitSlop={8}
                      style={[styles.seasonCheck, seasonComplete && styles.seasonCheckWatched]}>
                      {seasonPending ? (
                        <ActivityIndicator size={16} />
                      ) : seasonComplete ? (
                        <ThemedText style={styles.seasonCheckMark}>✓</ThemedText>
                      ) : null}
                    </Pressable>
                  </Pressable>

                  {expanded && (
                    <View style={styles.seasonBody}>
                      {isFetchingSeason && <ActivityIndicator style={styles.seasonSpinner} />}

                      {!isFetchingSeason && seasonData && seasonData.episodes.length > 0 && (
                        <View style={styles.episodeList}>
                          {seasonData.episodes.map((episode) => (
                            <EpisodeRow
                              key={episode.id}
                              episode={episode}
                              watched={watchedNumbers.includes(episode.episode_number)}
                              onPress={() =>
                                router.push({
                                  pathname: '/episode/[tvId]/[season]/[episode]',
                                  params: {
                                    tvId: String(tvId),
                                    season: String(season.season_number),
                                    episode: String(episode.episode_number),
                                  },
                                })
                              }
                              onToggle={() => toggleEpisode(episode.episode_number)}
                            />
                          ))}
                        </View>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </ScrollView>
      </SafeAreaView>

      <BottomSheet visible={!!confirmSheet} onClose={() => setConfirmSheet(null)} title="Earlier episodes unwatched">
        <ThemedText type="default" themeColor="textSecondary">
          There are earlier episodes of this show marked unwatched. Mark those as watched too?
        </ThemedText>
        <View style={styles.confirmActions}>
          <Pressable
            style={styles.confirmPrimary}
            onPress={() => {
              if (confirmSheet?.kind === 'episode') markWithPriorEpisodes(confirmSheet.episodeNumber, confirmSheet.runtimeMinutes);
              if (confirmSheet?.kind === 'season') markSeasonMutation.mutate({ seasonNumber: confirmSheet.seasonNumber, includePrior: true });
              setConfirmSheet(null);
            }}>
            <ThemedText type="smallBold" style={{ color: Colors.dark.primaryForeground }}>
              Mark all previous
            </ThemedText>
          </Pressable>
          <Pressable
            style={styles.confirmSecondary}
            onPress={() => {
              if (confirmSheet?.kind === 'episode') markSingleEpisodeWatched(confirmSheet.episodeNumber, confirmSheet.runtimeMinutes);
              if (confirmSheet?.kind === 'season') markSeasonMutation.mutate({ seasonNumber: confirmSheet.seasonNumber, includePrior: false });
              setConfirmSheet(null);
            }}>
            <ThemedText type="smallBold">{confirmSheet?.kind === 'season' ? 'Just this season' : 'Just this one'}</ThemedText>
          </Pressable>
        </View>
      </BottomSheet>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingBottom: Spacing.six,
  },
  backdropWrap: {
    width: '100%',
    height: 260,
    backgroundColor: Colors.dark.cosmicSurface,
  },
  backdropScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(5, 5, 10, 0.35)',
  },
  headerRow: {
    flexDirection: 'row',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    marginTop: -64,
  },
  poster: {
    width: 100,
    height: 150,
    borderRadius: Spacing.two,
    backgroundColor: Colors.dark.cosmicSurface,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.2)',
  },
  headerText: {
    flex: 1,
    justifyContent: 'flex-end',
    gap: Spacing.half,
    paddingBottom: Spacing.one,
  },
  statusBadge: {
    marginBottom: Spacing.half,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 2,
  },
  ratingBadges: {
    paddingHorizontal: Spacing.four,
    marginTop: Spacing.three,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    marginTop: Spacing.three,
  },
  primaryButton: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 999,
    paddingVertical: Spacing.two + 2,
    backgroundColor: 'rgba(139, 92, 246, 0.4)',
  },
  primaryButtonActive: {
    backgroundColor: Colors.dark.primary,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: Colors.dark.cosmicElevated,
  },
  overview: {
    paddingHorizontal: Spacing.four,
    marginTop: Spacing.three,
  },
  genreRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    marginTop: Spacing.three,
  },
  genreChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: 4,
  },
  progressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    marginHorizontal: Spacing.four,
    marginTop: Spacing.four,
    padding: Spacing.three,
    borderRadius: Spacing.three,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: Colors.dark.cosmicSurface,
  },
  seasonsHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    marginTop: Spacing.five,
    marginBottom: Spacing.two,
  },
  textButton: {
    minHeight: 24,
    justifyContent: 'center',
  },
  seasonList: {
    paddingHorizontal: Spacing.four,
    gap: Spacing.two,
  },
  seasonCard: {
    borderRadius: Spacing.three,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: Colors.dark.cosmicSurface,
    overflow: 'hidden',
  },
  seasonCardExpanded: {
    borderColor: 'rgba(139, 92, 246, 0.35)',
  },
  seasonHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three - 2,
  },
  seasonHeaderText: {
    flex: 1,
    gap: 1,
  },
  seasonBody: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
    paddingBottom: Spacing.two,
  },
  seasonCheck: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'rgba(163, 163, 184, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  seasonCheckWatched: {
    borderColor: Colors.dark.statusCompleted,
    backgroundColor: 'rgba(52, 211, 153, 0.2)',
  },
  seasonCheckMark: {
    color: Colors.dark.statusCompleted,
    fontWeight: '700',
  },
  seasonSpinner: {
    marginVertical: Spacing.four,
  },
  episodeList: {
    paddingHorizontal: Spacing.one,
    marginTop: Spacing.two,
    gap: Spacing.one,
  },
  confirmActions: {
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  confirmPrimary: {
    borderRadius: 999,
    paddingVertical: Spacing.three - 3,
    alignItems: 'center',
    backgroundColor: Colors.dark.primary,
  },
  confirmSecondary: {
    borderRadius: 999,
    paddingVertical: Spacing.three - 3,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
});
