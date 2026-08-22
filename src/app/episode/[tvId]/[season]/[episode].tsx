import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator } from 'react-native-paper';

import { getEpisodeImdbRating } from '@/api/omdb';
import { backdropUrl, getEpisodeDetails, getSeasonDetails, getTvDetails, posterUrl } from '@/api/tmdb';
import { FilterChip } from '@/components/filter-chip';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';
import { getWatchedEpisodeNumbers, markEpisodeUnwatched, markEpisodeWatched } from '@/db/queries';
import { formatCountdown, isUnaired } from '@/lib/format-air-date';
import { useTitleRatings } from '@/lib/title-ratings';
import { ensureShowFollowed, invalidateWatchState } from '@/lib/watch-status';

export default function EpisodeDetailScreen() {
  const { tvId: tvIdParam, season: seasonParam, episode: episodeParam } = useLocalSearchParams<{
    tvId: string;
    season: string;
    episode: string;
  }>();
  const tvId = Number(tvIdParam);
  const season = Number(seasonParam);
  const episodeNumber = Number(episodeParam);
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: episode, isLoading, isError } = useQuery({
    queryKey: ['episode', tvId, season, episodeNumber],
    queryFn: () => getEpisodeDetails(tvId, season, episodeNumber),
  });
  const { data: tvDetails } = useQuery({ queryKey: ['tv', tvId], queryFn: () => getTvDetails(tvId) });
  const { data: seasonData } = useQuery({ queryKey: ['season', tvId, season], queryFn: () => getSeasonDetails(tvId, season) });
  const { data: watchedNumbers = [] } = useQuery({
    queryKey: ['watched-episodes', tvId, season],
    queryFn: () => getWatchedEpisodeNumbers(tvId, season),
  });
  const watched = watchedNumbers.includes(episodeNumber);

  // Series-level ratings, shared with show detail via the same query keys. Rotten Tomatoes only
  // exists per-series in OMDB, so it's reused across every episode of this show.
  const { imdbId, rottenTomatoes: seriesRtRating } = useTitleRatings(tvId, 'tv');

  const { data: episodeImdbRating } = useQuery({
    queryKey: ['omdb', 'episode', imdbId, season, episodeNumber],
    queryFn: () => getEpisodeImdbRating(imdbId!, season, episodeNumber),
    enabled: !!imdbId,
    retry: false,
    staleTime: 1000 * 60 * 60 * 24,
  });

  // --- Prev/next navigation, crossing season boundaries lazily ---
  const seasons = (tvDetails?.seasons ?? []).filter((s) => s.season_number > 0).map((s) => s.season_number);
  const seasonIdx = seasons.indexOf(season);
  const prevSeasonNumber = seasonIdx > 0 ? seasons[seasonIdx - 1] : null;
  const nextSeasonNumber = seasonIdx >= 0 && seasonIdx < seasons.length - 1 ? seasons[seasonIdx + 1] : null;

  const episodes = seasonData?.episodes ?? [];
  const idxInSeason = episodes.findIndex((e) => e.episode_number === episodeNumber);
  const atStartBoundary = idxInSeason === 0;
  const atEndBoundary = idxInSeason === episodes.length - 1;

  const { data: prevSeasonData } = useQuery({
    queryKey: ['season', tvId, prevSeasonNumber],
    queryFn: () => getSeasonDetails(tvId, prevSeasonNumber!),
    enabled: atStartBoundary && prevSeasonNumber != null,
  });
  const { data: nextSeasonData } = useQuery({
    queryKey: ['season', tvId, nextSeasonNumber],
    queryFn: () => getSeasonDetails(tvId, nextSeasonNumber!),
    enabled: atEndBoundary && nextSeasonNumber != null,
  });

  const prevTarget =
    idxInSeason > 0
      ? { season, episode: episodes[idxInSeason - 1].episode_number }
      : prevSeasonData && prevSeasonData.episodes.length > 0
        ? { season: prevSeasonNumber!, episode: prevSeasonData.episodes[prevSeasonData.episodes.length - 1].episode_number }
        : null;
  const nextTarget =
    idxInSeason >= 0 && idxInSeason < episodes.length - 1
      ? { season, episode: episodes[idxInSeason + 1].episode_number }
      : nextSeasonData && nextSeasonData.episodes.length > 0
        ? { season: nextSeasonNumber!, episode: nextSeasonData.episodes[0].episode_number }
        : null;

  function goTo(target: { season: number; episode: number }) {
    router.replace({ pathname: '/episode/[tvId]/[season]/[episode]', params: { tvId: String(tvId), season: String(target.season), episode: String(target.episode) } });
  }

  function toggleWatched() {
    if (!episode) return;
    if (watched) {
      markEpisodeUnwatched(tvId, season, episodeNumber);
    } else {
      if (tvDetails) ensureShowFollowed(queryClient, { id: tvId, name: tvDetails.name, posterPath: tvDetails.poster_path });
      markEpisodeWatched(tvId, season, episodeNumber, episode.runtime);
    }
    invalidateWatchState(queryClient, tvId);
  }

  if (isLoading) {
    return (
      <ThemedView style={styles.centered}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  if (isError || !episode) {
    return (
      <ThemedView style={styles.centered}>
        <ThemedText themeColor="textSecondary">Couldn&apos;t load this episode.</ThemedText>
      </ThemedView>
    );
  }

  const still = backdropUrl(episode.still_path, 'w780');
  const unaired = isUnaired(episode.air_date);
  const countdown = formatCountdown(episode.air_date);
  const trailer = episode.videos[0] ?? null;
  const cast = tvDetails?.cast.slice(0, 6) ?? [];

  // Sources with no data are dropped, not shown as "—" — OMDB has no Rotten Tomatoes score for
  // most series, and a permanent dash reads as a broken integration.
  const ratingTiles = [
    { label: 'TMDB', value: episode.vote_average ? episode.vote_average.toFixed(1) : null },
    { label: 'Rotten Tomatoes', value: seriesRtRating },
    { label: 'IMDB', value: episodeImdbRating },
  ].filter((tile): tile is { label: string; value: string } => !!tile.value);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.stillWrap}>
            {still && <Image source={{ uri: still }} style={[StyleSheet.absoluteFill, unaired && styles.stillDimmed]} contentFit="cover" />}
            <View style={styles.stillScrim} />
            <View style={styles.headerRow}>
              <Pressable onPress={() => router.back()} style={styles.backButton} hitSlop={8}>
                <Ionicons name="arrow-back" size={24} color={Colors.dark.text} />
              </Pressable>
            </View>
          </View>

          <View style={styles.body}>
            <ThemedText type="smallBold" themeColor="primary" style={styles.seLabel}>
              S{season} · E{episodeNumber}
            </ThemedText>
            <ThemedText type="subtitle">{episode.name}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {unaired ? (countdown ?? 'Date TBA') : `${episode.air_date} · ${episode.runtime ?? '?'}m`}
            </ThemedText>
          </View>

          {ratingTiles.length > 0 && (
            <View style={styles.ratingsRow}>
              {ratingTiles.map((tile) => (
                <RatingTile key={tile.label} label={tile.label} value={tile.value} />
              ))}
            </View>
          )}

          {trailer && (
            <Pressable style={styles.trailerButton} onPress={() => openBrowserAsync(trailer.url)}>
              <Ionicons name="play-circle" size={18} color={Colors.dark.primary} />
              <ThemedText type="linkPrimary">Watch trailer</ThemedText>
            </Pressable>
          )}

          {episode.overview ? (
            <ThemedText type="default" themeColor="textSecondary" style={styles.overview}>
              {episode.overview}
            </ThemedText>
          ) : null}

          {cast.length > 0 && (
            <View style={styles.section}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.sectionLabel}>
                CAST
              </ThemedText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.castRow}>
                {cast.map((member) => (
                  <View key={member.id} style={styles.castItem}>
                    {posterUrl(member.profile_path, 'w185') ? (
                      <Image source={{ uri: posterUrl(member.profile_path, 'w185')! }} style={styles.castAvatar} contentFit="cover" />
                    ) : (
                      <ThemedView type="cosmicSurface" style={styles.castAvatar} />
                    )}
                    <ThemedText type="small" numberOfLines={1} style={styles.castName}>
                      {member.name}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.castCharacter}>
                      {member.character}
                    </ThemedText>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {episode.guest_stars.length > 0 && (
            <View style={styles.section}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.sectionLabel}>
                GUEST STARS
              </ThemedText>
              <View style={styles.guestRow}>
                {episode.guest_stars.map((guest) => (
                  <FilterChip key={guest.id} label={`${guest.name} as ${guest.character}`} />
                ))}
              </View>
            </View>
          )}

          {unaired ? (
            <View style={styles.upcomingBanner}>
              <ThemedText type="linkPrimary">This episode hasn&apos;t aired yet</ThemedText>
            </View>
          ) : (
            <Pressable onPress={toggleWatched} style={[styles.watchButton, watched && styles.watchButtonWatched]}>
              <ThemedText type="smallBold" style={{ color: watched ? Colors.dark.statusCompleted : Colors.dark.primaryForeground }}>
                {watched ? 'Mark unwatched' : 'Mark watched'}
              </ThemedText>
            </Pressable>
          )}

          <View style={styles.navRow}>
            <Pressable disabled={!prevTarget} onPress={() => prevTarget && goTo(prevTarget)} style={styles.navButton}>
              <ThemedText type="smallBold" style={{ color: prevTarget ? Colors.dark.text : 'rgba(244,244,248,0.3)' }}>
                ← Previous
              </ThemedText>
            </Pressable>
            <Pressable disabled={!nextTarget} onPress={() => nextTarget && goTo(nextTarget)} style={styles.navButton}>
              <ThemedText type="smallBold" style={{ color: nextTarget ? Colors.dark.text : 'rgba(244,244,248,0.3)' }}>
                Next →
              </ThemedText>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function RatingTile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.ratingTile}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.ratingLabel} numberOfLines={1}>
        {label.toUpperCase()}
      </ThemedText>
      <ThemedText type="subtitle" style={styles.ratingValue}>
        {value}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingBottom: Spacing.six },
  stillWrap: { width: '100%', height: 200, backgroundColor: Colors.dark.cosmicSurface },
  stillDimmed: { opacity: 0.6 },
  stillScrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(5, 5, 10, 0.35)' },
  headerRow: { height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: Spacing.four, marginTop: Spacing.three, gap: Spacing.half },
  seLabel: { letterSpacing: 0.4 },
  ratingsRow: { flexDirection: 'row', gap: Spacing.two, paddingHorizontal: Spacing.four, marginTop: Spacing.three },
  ratingTile: {
    flex: 1,
    borderRadius: Spacing.two,
    backgroundColor: Colors.dark.cosmicSurface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    paddingVertical: Spacing.two,
    alignItems: 'center',
    gap: 2,
  },
  ratingLabel: { fontSize: 10, letterSpacing: 0.4 },
  ratingValue: { fontSize: 16 },
  trailerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two - 2,
    marginHorizontal: Spacing.four,
    marginTop: Spacing.three,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.4)',
    backgroundColor: 'rgba(139, 92, 246, 0.12)',
    paddingVertical: Spacing.two + 2,
  },
  overview: { paddingHorizontal: Spacing.four, marginTop: Spacing.three },
  section: { marginTop: Spacing.four, gap: Spacing.two },
  sectionLabel: { paddingHorizontal: Spacing.four, letterSpacing: 0.4, fontSize: 12 },
  castRow: { paddingHorizontal: Spacing.four, gap: Spacing.three },
  castItem: { width: 76, alignItems: 'center', gap: Spacing.one },
  castAvatar: { width: 64, height: 64, borderRadius: 32 },
  castName: { textAlign: 'center' },
  castCharacter: { textAlign: 'center', fontSize: 11 },
  guestRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, paddingHorizontal: Spacing.four },
  upcomingBanner: {
    marginHorizontal: Spacing.four,
    marginTop: Spacing.five,
    padding: Spacing.three,
    borderRadius: Spacing.three,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.25)',
    backgroundColor: 'rgba(139, 92, 246, 0.08)',
    alignItems: 'center',
  },
  watchButton: {
    marginHorizontal: Spacing.four,
    marginTop: Spacing.five,
    borderRadius: 999,
    paddingVertical: Spacing.three,
    alignItems: 'center',
    backgroundColor: Colors.dark.primary,
  },
  watchButtonWatched: {
    backgroundColor: 'rgba(52, 211, 153, 0.15)',
  },
  navRow: { flexDirection: 'row', gap: Spacing.two + 2, paddingHorizontal: Spacing.four, marginTop: Spacing.five },
  navButton: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: Spacing.two + 4,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
});
