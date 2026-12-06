import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Text, View, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '../theme/useTheme';
import useCommunityViewModel from '../viewmodels/useCommunityViewModel';

interface Props {
  challengeId: string;
}

function CommunityEvidenceImage({ uri, onRefresh }: { uri: string | null; onRefresh: () => Promise<boolean> }) {
  const { colors } = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const refreshAttempted = useRef(false);
  const refreshInFlight = useRef(false);

  const refreshOnce = useCallback(async () => {
    if (refreshAttempted.current || refreshInFlight.current || unavailable) return false;
    refreshAttempted.current = true;
    refreshInFlight.current = true;
    setRefreshing(true);
    let refreshed = false;
    try { refreshed = await onRefresh(); } catch { /* show the generic unavailable state */ }
    refreshInFlight.current = false;
    setRefreshing(false);
    if (!refreshed) setUnavailable(true);
    return refreshed;
  }, [onRefresh, unavailable]);

  useEffect(() => {
    if (!uri && !unavailable) void refreshOnce();
  }, [refreshOnce, unavailable, uri]);

  const handleImageError = () => {
    if (refreshAttempted.current) {
      if (!refreshInFlight.current) setUnavailable(true);
      return;
    }
    void refreshOnce();
  };

  if (refreshing) return <ActivityIndicator color={colors.primary} style={styles.imageState} />;
  if (unavailable || !uri) return <Text style={[styles.imageUnavailable, { color: colors.muted }]}>Image unavailable.</Text>;
  return <Image source={{ uri }} style={styles.image} accessibilityLabel="Shared workout evidence" onError={handleImageError} />;
}

export default function CommunityTab({ challengeId }: Props) {
  const { colors } = useTheme();
  const vm = useCommunityViewModel(challengeId);

  if (vm.loading) return <ActivityIndicator color={colors.primary} style={styles.state} />;
  if (vm.error) return <TouchableOpacity onPress={() => { void vm.refresh(); }}><Text style={[styles.stateText, { color: colors.muted }]}>{vm.error} Tap to retry.</Text></TouchableOpacity>;
  if (vm.posts.length === 0) return <Text style={[styles.stateText, { color: colors.muted }]}>No community evidence has been shared for this challenge yet.</Text>;

  return (
    <View>
      <Text style={[styles.note, { color: colors.muted }]}>Community submissions shared with this challenge.</Text>
      <View style={styles.grid}>
      {vm.posts.map((post) => (
        <View key={post.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.track }]}>
          <CommunityEvidenceImage uri={post.uri} onRefresh={() => vm.refreshImage(post.id)} />
          <Text style={[styles.uploader, { color: colors.text }]} numberOfLines={1}>{post.uploaderName ?? 'Community member'}</Text>
          <Text style={[styles.caption, { color: colors.text }]}>{post.note || 'Shared evidence'}</Text>
          <Text style={[styles.date, { color: colors.muted }]}>{new Date(post.submittedAt).toLocaleString()}</Text>
        </View>
      ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  state: { padding: 24 },
  stateText: { padding: 18, textAlign: 'center', fontSize: 13, lineHeight: 19 },
  note: { fontSize: 12, lineHeight: 18, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  card: { width: '48.5%', borderWidth: 1, borderRadius: 16, padding: 9, marginBottom: 12 },
  image: { width: '100%', height: 150, borderRadius: 12, backgroundColor: '#EEEAF8' },
  imageState: { width: '100%', height: 150 },
  imageUnavailable: { padding: 18, minHeight: 70, textAlign: 'center', textAlignVertical: 'center', fontSize: 13 },
  uploader: { fontSize: 12, fontWeight: '800', marginTop: 8 },
  caption: { fontSize: 12, fontWeight: '700', marginTop: 4 },
  date: { fontSize: 11, marginTop: 5 },
});
