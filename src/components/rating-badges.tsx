import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';

const SOURCE_COLORS = {
  tmdb: Colors.dark.primary,
  imdb: '#F5C518',
  rt: '#FA320A',
} as const;

export interface RatingBadgesProps {
  /** TMDB's 0–10 vote average, unformatted. */
  tmdb?: number | null;
  /** OMDB's IMDB rating, already a string like "8.3". */
  imdb?: string | null;
  /** OMDB's Rotten Tomatoes score, already a string like "87%". */
  rottenTomatoes?: string | null;
  style?: StyleProp<ViewStyle>;
}

/**
 * Compact inline rating pills. Sources with no data are dropped rather than shown as "—" —
 * OMDB simply has no Rotten Tomatoes score for most series, and a permanent dash reads as broken.
 */
export function RatingBadges({ tmdb, imdb, rottenTomatoes, style }: RatingBadgesProps) {
  const badges = [
    tmdb ? { key: 'tmdb', label: 'TMDB', value: tmdb.toFixed(1), color: SOURCE_COLORS.tmdb } : null,
    imdb ? { key: 'imdb', label: 'IMDb', value: imdb, color: SOURCE_COLORS.imdb } : null,
    rottenTomatoes ? { key: 'rt', label: 'RT', value: rottenTomatoes, color: SOURCE_COLORS.rt } : null,
  ].filter((badge) => badge !== null);

  if (badges.length === 0) return null;

  return (
    <View style={[styles.row, style]}>
      {badges.map((badge) => (
        <View key={badge.key} style={styles.badge}>
          <View style={[styles.dot, { backgroundColor: badge.color }]} />
          <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
            {badge.label}
          </ThemedText>
          <ThemedText type="smallBold">{badge.value}</ThemedText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    alignItems: 'center',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: Colors.dark.cosmicSurface,
    paddingHorizontal: Spacing.two,
    paddingVertical: 4,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    fontSize: 11,
    letterSpacing: 0.3,
  },
});
