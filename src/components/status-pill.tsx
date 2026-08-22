import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import type { StatusPillState } from '@/lib/recommendations';

const config: Record<StatusPillState, { label: string; color: string }> = {
  live: { label: 'Live', color: Colors.dark.statusCompleted },
  cached: { label: 'Cached', color: Colors.dark.textSecondary },
  'slowed-down': { label: 'Slowed down — TMDB is rate limiting', color: Colors.dark.statusWatching },
  offline: { label: 'Showing offline picks — TMDB unavailable', color: Colors.dark.statusDropped },
};

export function StatusPill({ state }: { state: StatusPillState }) {
  const { label, color } = config[state];

  return (
    <View style={[styles.pill, { borderColor: `${color}4d`, backgroundColor: `${color}1f` }]}>
      <ThemedText type="small" style={[styles.label, { color }]}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: 4,
  },
  label: {
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 0.3,
  },
});
