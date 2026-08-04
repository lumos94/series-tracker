import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { posterUrl, type MediaType } from '@/api/tmdb';
import type { WatchStatus } from '@/lib/watch-status';

const sizeConfig = {
  sm: { width: 112, height: 160 },
  md: { width: 144, height: 208 },
  lg: { width: 176, height: 256 },
} as const;

const statusIconConfig: Record<WatchStatus, { icon: keyof typeof Ionicons.glyphMap; color: string }> = {
  watching: { icon: 'play', color: Colors.dark.statusWatching },
  completed: { icon: 'checkmark', color: Colors.dark.statusCompleted },
  planned: { icon: 'bookmark', color: Colors.dark.statusPlanned },
  dropped: { icon: 'close', color: Colors.dark.statusDropped },
};

export interface PosterCardProps {
  id: number;
  type: MediaType;
  title: string;
  posterPath: string | null;
  status?: WatchStatus;
  size?: keyof typeof sizeConfig;
  fill?: boolean;
  /** Shown as a small corner icon-button (TV items only, from the caller) — marks the entire show watched. */
  onMarkAll?: () => void;
}

export function PosterCard({ id, type, title, posterPath, status, size = 'md', fill = false, onMarkAll }: PosterCardProps) {
  const poster = posterUrl(posterPath, size === 'lg' ? 'w342' : 'w185');
  const href = type === 'tv' ? ({ pathname: '/show/[id]', params: { id: String(id) } } as const) : ({ pathname: '/movie/[id]', params: { id: String(id) } } as const);
  const frameStyle = fill ? styles.frameFill : sizeConfig[size];

  return (
    <Link href={href} asChild>
      <Pressable style={StyleSheet.flatten([styles.card, !fill && { width: sizeConfig[size].width }])}>
        <View style={[styles.frame, frameStyle]}>
          {poster ? (
            <Image source={{ uri: poster }} style={styles.image} contentFit="cover" />
          ) : (
            <View style={styles.noImage}>
              <ThemedText type="small" themeColor="textSecondary">
                No image
              </ThemedText>
            </View>
          )}

          {status && (
            <View style={[styles.statusBadge, { backgroundColor: statusIconConfig[status].color }]}>
              <Ionicons name={statusIconConfig[status].icon} size={12} color={Colors.dark.text} />
            </View>
          )}

          {onMarkAll && (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onMarkAll();
              }}
              hitSlop={8}
              style={styles.markAllButton}>
              <Ionicons name="checkmark-done" size={13} color={Colors.dark.primary} />
            </Pressable>
          )}
        </View>
        <ThemedText type="small" numberOfLines={2} style={styles.title}>
          {title}
        </ThemedText>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
  },
  frame: {
    borderRadius: Spacing.three,
    overflow: 'hidden',
    backgroundColor: Colors.dark.cosmicSurface,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.2)',
  },
  frameFill: {
    width: '100%',
    aspectRatio: 2 / 3,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  noImage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadge: {
    position: 'absolute',
    right: Spacing.two,
    top: Spacing.two,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markAllButton: {
    position: 'absolute',
    right: Spacing.two,
    bottom: Spacing.two,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(5, 5, 10, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.4)',
  },
  title: {
    lineHeight: 18,
  },
});
