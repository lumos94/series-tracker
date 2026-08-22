import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator } from 'react-native-paper';

import { HorizontalList } from '@/components/horizontal-list';
import { PosterCard } from '@/components/poster-card';
import { StatusPill } from '@/components/status-pill';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TuneAlgorithmSheet } from '@/components/tune-algorithm-sheet';
import { Colors, Spacing } from '@/constants/theme';
import { getFollowedShows } from '@/db/queries';
import { deriveStatusPill, useFinishWhatYouStarted, useRecommendations } from '@/lib/recommendations';

function ContinueWatching() {
  const shows = getFollowedShows();

  if (shows.length === 0) return null;

  return (
    <HorizontalList title="Continue Watching">
      {shows.map((show) => (
        <PosterCard key={show.id} id={show.id} type="tv" title={show.name} posterPath={show.posterPath} status="watching" size="md" />
      ))}
    </HorizontalList>
  );
}

export default function ForYouScreen() {
  const { sections, isLoading, query } = useRecommendations(10);
  const statusPill = deriveStatusPill(query);
  const finishWhatYouStarted = useFinishWhatYouStarted();
  const [tuningOpen, setTuningOpen] = useState(false);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Ionicons name="sparkles" size={20} color={Colors.dark.primary} />
            <ThemedText type="title" style={styles.headerTitle}>
              For You
            </ThemedText>
          </View>
          <View style={styles.headerActions}>
            <Pressable style={styles.searchButton} onPress={() => setTuningOpen(true)}>
              <Ionicons name="options-outline" size={16} color={Colors.dark.textSecondary} />
            </Pressable>
            <Link href="/discover" asChild>
              <Pressable style={styles.searchButton}>
                <Ionicons name="search" size={16} color={Colors.dark.textSecondary} />
              </Pressable>
            </Link>
          </View>
        </View>

        {statusPill && (
          <View style={styles.pillWrap}>
            <StatusPill state={statusPill} />
          </View>
        )}

        <ScrollView contentContainerStyle={styles.scrollContent}>
          <ContinueWatching />

          {finishWhatYouStarted.length > 0 && (
            <HorizontalList
              title="Finish what you started"
              subtitle={`Because you're ${finishWhatYouStarted[0].progress}% into ${finishWhatYouStarted[0].title}`}>
              {finishWhatYouStarted.map((show) => (
                <PosterCard key={show.id} id={show.id} type="tv" title={show.title} posterPath={show.posterPath} status="watching" size="md" />
              ))}
            </HorizontalList>
          )}

          {isLoading && (
            <View style={styles.loading}>
              <ActivityIndicator />
              <ThemedText type="small" themeColor="textSecondary">
                Finding picks based on your watch history…
              </ThemedText>
            </View>
          )}

          {!isLoading && sections.length === 0 && (
            <View style={styles.empty}>
              <ThemedText type="default" themeColor="textSecondary">
                Follow or watch a few shows and movies to unlock personalized picks.
              </ThemedText>
            </View>
          )}

          {sections.map((section) => (
            <HorizontalList key={section.id} title={section.title}>
              {section.items.map((item) => (
                <PosterCard key={`${section.id}-${item.id}`} id={item.id} type={item.type} title={item.title} posterPath={item.posterPath} size="md" />
              ))}
            </HorizontalList>
          ))}
        </ScrollView>
      </SafeAreaView>

      <TuneAlgorithmSheet visible={tuningOpen} onClose={() => setTuningOpen(false)} />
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  headerTitle: {
    fontSize: 22,
  },
  headerActions: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  searchButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  pillWrap: {
    paddingHorizontal: Spacing.four,
    marginBottom: Spacing.two,
  },
  scrollContent: {
    paddingBottom: Spacing.six,
  },
  loading: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.five,
  },
  empty: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.four,
  },
});
