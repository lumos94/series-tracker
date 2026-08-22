import { Ionicons } from '@expo/vector-icons';
import { Host, Slider } from '@expo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ActivityIndicator } from 'react-native-paper';

import { BottomSheet } from '@/components/bottom-sheet';
import { PosterCard } from '@/components/poster-card';
import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import {
  DEFAULT_RECOMMENDATION_WEIGHTS,
  getRecommendationSections,
  saveRecommendationWeights,
  useRecommendationWeights,
  type RecommendationWeights,
} from '@/lib/recommendations';

const SLIDER_FIELDS: { key: keyof RecommendationWeights; label: string }[] = [
  { key: 'genre', label: 'Genre match' },
  { key: 'similar', label: 'Similar to watched' },
  { key: 'progress', label: 'Watch progress' },
  { key: 'popularity', label: 'Popularity' },
  { key: 'rating', label: 'Rating' },
  { key: 'freshness', label: 'Freshness' },
];

export function TuneAlgorithmSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { data: persisted } = useRecommendationWeights();
  const [draft, setDraft] = useState<RecommendationWeights>(persisted ?? DEFAULT_RECOMMENDATION_WEIGHTS);
  const [coldStart, setColdStart] = useState(false);

  // Reset the draft from persisted weights each time the sheet opens (React's
  // recommended "adjust state during render" pattern — avoids an effect + extra render).
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setDraft(persisted ?? DEFAULT_RECOMMENDATION_WEIGHTS);
  }

  const { data: previewSections, isLoading: previewLoading } = useQuery({
    queryKey: ['recommendations-preview-cold-start', JSON.stringify(draft)],
    queryFn: () => getRecommendationSections([], 5, draft),
    enabled: visible && coldStart,
  });

  function save() {
    saveRecommendationWeights(draft);
    queryClient.invalidateQueries({ queryKey: ['recommendation-weights'] });
    onClose();
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Tune your algorithm">
      <View style={styles.headerRow}>
        <Pressable style={styles.resetButton} onPress={() => setDraft(DEFAULT_RECOMMENDATION_WEIGHTS)}>
          <Ionicons name="refresh" size={15} color={Colors.dark.textSecondary} />
          <ThemedText type="smallBold" themeColor="textSecondary">
            Reset
          </ThemedText>
        </Pressable>
      </View>

      {SLIDER_FIELDS.map(({ key, label }) => (
        <View key={key} style={styles.sliderRow}>
          <View style={styles.sliderLabelRow}>
            <ThemedText type="small">{label}</ThemedText>
            <ThemedText type="smallBold" themeColor="primary">
              {Math.round(draft[key])}
            </ThemedText>
          </View>
          <Host style={styles.slider} matchContents={{ vertical: true }}>
            <Slider
              value={draft[key]}
              min={0}
              max={100}
              step={1}
              onValueChange={(value) => setDraft((prev) => ({ ...prev, [key]: Math.round(value) }))}
            />
          </Host>
        </View>
      ))}

      <View style={styles.coldStartRow}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.coldStartLabel}>
          Preview cold start (ignore my history)
        </ThemedText>
        <Pressable style={[styles.coldStartToggle, coldStart && styles.coldStartToggleOn]} onPress={() => setColdStart((v) => !v)}>
          <ThemedText type="smallBold" style={{ color: coldStart ? Colors.dark.primaryForeground : Colors.dark.textSecondary }}>
            {coldStart ? 'On' : 'Off'}
          </ThemedText>
        </Pressable>
      </View>

      {coldStart && (
        <View style={styles.previewWrap}>
          {previewLoading && <ActivityIndicator />}
          {!previewLoading && (previewSections ?? []).length === 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              No preview available with empty history yet.
            </ThemedText>
          )}
          {(previewSections ?? []).slice(0, 1).map((section) => (
            <View key={section.id} style={styles.previewRow}>
              {section.items.slice(0, 4).map((item) => (
                <PosterCard key={item.id} id={item.id} type={item.type} title={item.title} posterPath={item.posterPath} size="sm" />
              ))}
            </View>
          ))}
        </View>
      )}

      <Pressable style={styles.saveButton} onPress={save}>
        <ThemedText type="smallBold" style={{ color: Colors.dark.primaryForeground }}>
          Save changes
        </ThemedText>
      </Pressable>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  resetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sliderRow: {
    gap: Spacing.one,
  },
  sliderLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  slider: {
    height: 32,
  },
  coldStartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.two,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  coldStartLabel: {
    flex: 1,
    marginRight: Spacing.two,
  },
  coldStartToggle: {
    borderRadius: 999,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
    backgroundColor: Colors.dark.cosmicElevated,
  },
  coldStartToggleOn: {
    backgroundColor: Colors.dark.primary,
  },
  previewWrap: {
    gap: Spacing.two,
  },
  previewRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  saveButton: {
    borderRadius: 999,
    paddingVertical: Spacing.three,
    alignItems: 'center',
    backgroundColor: Colors.dark.primary,
  },
});
