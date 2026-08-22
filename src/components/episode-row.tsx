import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';
import { posterUrl, type Episode } from '@/api/tmdb';
import { formatCountdown, isUnaired } from '@/lib/format-air-date';

export function EpisodeRow({
  episode,
  watched,
  onPress,
  onToggle,
}: {
  episode: Episode;
  watched: boolean;
  onPress: () => void;
  onToggle: () => void;
}) {
  const still = posterUrl(episode.still_path, 'w185');
  const unaired = isUnaired(episode.air_date);
  const countdown = formatCountdown(episode.air_date);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, unaired && styles.rowUnaired, pressed && styles.rowPressed]}>
      <View style={styles.stillFrame}>
        {still ? (
          <Image source={{ uri: still }} style={styles.still} contentFit="cover" />
        ) : (
          <ThemedView type="cosmicSurface" style={styles.still}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.stillFallback}>
              E{episode.episode_number}
            </ThemedText>
          </ThemedView>
        )}
        {!watched && unaired && countdown && (
          <View style={styles.countdownPill}>
            <ThemedText style={styles.countdownText}>{countdown}</ThemedText>
          </View>
        )}
      </View>

      <View style={styles.text}>
        <View style={styles.textHeader}>
          <ThemedText type="small" themeColor="textSecondary">
            E{episode.episode_number}
          </ThemedText>
          <ThemedText type="smallBold" numberOfLines={1} style={styles.name}>
            {episode.name}
          </ThemedText>
        </View>
        {episode.overview ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
            {episode.overview}
          </ThemedText>
        ) : null}
        {episode.air_date && (
          <ThemedText type="small" themeColor="textSecondary" style={styles.airDate}>
            {episode.air_date}
          </ThemedText>
        )}
      </View>

      {!unaired && (
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onToggle();
          }}
          hitSlop={8}
          style={[styles.checkCircle, watched && styles.checkCircleWatched]}>
          {watched && <ThemedText style={styles.checkCircleMark}>✓</ThemedText>}
        </Pressable>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Spacing.three,
    padding: Spacing.two,
  },
  rowPressed: {
    opacity: 0.7,
  },
  rowUnaired: {
    opacity: 0.5,
  },
  countdownPill: {
    position: 'absolute',
    left: 4,
    top: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(5, 5, 10, 0.75)',
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  countdownText: {
    fontSize: 10,
    fontWeight: '600',
    color: Colors.dark.primary,
  },
  stillFrame: {
    width: 112,
    height: 64,
    borderRadius: Spacing.two,
    overflow: 'hidden',
  },
  still: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stillFallback: {
    fontSize: 10,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  textHeader: {
    flexDirection: 'row',
    gap: Spacing.two,
    alignItems: 'baseline',
  },
  name: {
    flex: 1,
  },
  airDate: {
    fontSize: 10,
  },
  checkCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'rgba(163, 163, 184, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleWatched: {
    borderColor: Colors.dark.statusCompleted,
    backgroundColor: 'rgba(52, 211, 153, 0.2)',
  },
  checkCircleMark: {
    color: Colors.dark.statusCompleted,
    fontWeight: '700',
  },
});
