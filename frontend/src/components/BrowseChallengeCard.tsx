
import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ImageBackground,
} from 'react-native';

import type { ChallengeRecord } from '../repositories/challengeRepository';
import { getValidChallengeImageUrl } from '../data/challengeImages';

interface BrowseChallengeCardProps {
  challenge: ChallengeRecord;
  colors: {
    card: string;
    track: string;
    text: string;
    muted: string;
    primary: string;
  };
  onViewDetails: () => void;
}

export default function BrowseChallengeCard({
  challenge,
  colors,
  onViewDetails,
}: BrowseChallengeCardProps) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const remoteImageUrl = getValidChallengeImageUrl(challenge.image_url);
  const useRemoteImage = !!remoteImageUrl && remoteImageUrl !== failedImageUrl;
  const imageSource = useRemoteImage ? { uri: remoteImageUrl } : undefined;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: colors.track,
        },
      ]}
    >
      {/* Challenge photo */}
      <ImageBackground
        source={imageSource}
        style={styles.cover}
        imageStyle={styles.coverImage}
        resizeMode="cover"
        onError={useRemoteImage ? () => setFailedImageUrl(remoteImageUrl) : undefined}
      >
        <View style={styles.imageOverlay} />

        <View style={styles.photoLabel}>
          <Text style={styles.photoLabelText}>
            {challenge.category}
          </Text>
        </View>
      </ImageBackground>

      {/* Challenge details */}
      <View style={styles.details}>
        <Text
          style={[styles.title, { color: colors.text }]}
          numberOfLines={2}
        >
          {challenge.title}
        </Text>

        <Text
          style={[styles.description, { color: colors.muted }]}
          numberOfLines={3}
        >
          {challenge.description}
        </Text>

        <View style={styles.metadata}>
          <Text style={[styles.metaText, { color: colors.muted }]}>
            ▦ {challenge.duration_days} days
          </Text>

          <Text style={styles.reward}>
            👑 +{challenge.reward_points}
          </Text>

          <Text style={[styles.metaText, { color: colors.muted }]}>
            🎯 {challenge.goal_value} {challenge.goal_unit}
          </Text>
        </View>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={onViewDetails}
          accessibilityRole="button"
          accessibilityLabel={`View details for ${challenge.title}`}
          style={[
            styles.detailsButton,
            { backgroundColor: colors.primary },
          ]}
        >
          <Text style={styles.detailsButtonText}>
            View Challenge Details →
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    borderRadius: 20,
    borderWidth: 1,
    padding: 10,
    marginBottom: 13,
    gap: 11,
    minHeight: 176,
    overflow: 'hidden',
  },
  cover: {
    width: '36%',
    minHeight: 155,
    borderRadius: 14,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    backgroundColor: '#D8A4ED',
  },
  coverImage: {
    width: '100%',
    height: '100%',
    borderRadius: 14,
  },
  imageOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(20, 10, 40, 0.12)',
  },
  photoLabel: {
    backgroundColor: 'rgba(20, 10, 40, 0.62)',
    paddingVertical: 7,
    paddingHorizontal: 4,
  },
  photoLabelText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    textAlign: 'center',
  },
  details: {
    flex: 1,
    justifyContent: 'space-between',
    paddingVertical: 3,
    gap: 8,
  },
  title: {
    fontSize: 13,
    fontWeight: '800',
  },
  description: {
    fontSize: 11,
    lineHeight: 16,
  },
  metadata: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 4,
  },
  metaText: {
    fontSize: 9,
    fontWeight: '600',
  },
  reward: {
    fontSize: 10,
    color: '#F5A623',
    fontWeight: '800',
  },
  detailsButton: {
    minHeight: 38,
    paddingHorizontal: 5,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailsButtonText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
});
