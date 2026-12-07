import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/useTheme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Info = { label: string; color: string; icon: IconName; hint: string };

// The challenge's own status, set by the admin (and by its dates).
const CHALLENGE_INFO: Record<string, Info> = {
  upcoming: { label: 'Upcoming', color: '#3B82F6', icon: 'time-outline', hint: 'Not started yet. You can join now and mark days once it starts.' },
  active: { label: 'Active', color: '#16A34A', icon: 'play-circle-outline', hint: 'Running now. Joined users can mark today and past days.' },
  completed: { label: 'Ended', color: '#6B7280', icon: 'flag-outline', hint: 'This challenge is over. Joining and progress are closed.' },
  cancelled: { label: 'Cancelled', color: '#DC2626', icon: 'close-circle-outline', hint: 'The admin cancelled this challenge for everyone.' },
};

// Your own status inside this challenge.
function userInfo(participantStatus: string | null, isCompleted: boolean): Info {
  if (isCompleted || participantStatus === 'completed') {
    return { label: 'Completed', color: '#16A34A', icon: 'trophy-outline', hint: 'You finished every day. Well done!' };
  }
  if (participantStatus === 'joined') {
    return { label: 'Joined', color: '#7C3AED', icon: 'checkmark-circle-outline', hint: 'You are taking part. Use Withdraw to leave.' };
  }
  if (participantStatus === 'withdrawn') {
    return { label: 'Withdrawn', color: '#D97706', icon: 'exit-outline', hint: 'You left this challenge. Join again to continue. Your progress is kept.' };
  }
  return { label: 'Not joined', color: '#6B7280', icon: 'person-add-outline', hint: 'You have not joined this challenge yet.' };
}

interface Props {
  challengeStatus: string;
  participantStatus: string | null;
  isCompleted: boolean;
}

export default function ChallengeStatusCard({ challengeStatus, participantStatus, isCompleted }: Props) {
  const { colors } = useTheme();
  const challenge = CHALLENGE_INFO[challengeStatus] ?? { label: challengeStatus || 'Unknown', color: '#6B7280', icon: 'help-circle-outline' as IconName, hint: '' };
  const user = userInfo(participantStatus, isCompleted);

  return (
    <View style={[styles.card, { backgroundColor: colors.card }]}>
      {[{ title: 'Challenge status', info: challenge }, { title: 'Your status', info: user }].map(({ title, info }) => (
        <View key={title} style={styles.row}>
          <Ionicons name={info.icon} size={20} color={info.color} />
          <View style={styles.textWrap}>
            <View style={styles.titleRow}>
              <Text style={[styles.title, { color: colors.muted }]}>{title}</Text>
              <View style={[styles.badge, { backgroundColor: `${info.color}22` }]}>
                <Text style={[styles.badgeText, { color: info.color }]}>{info.label}</Text>
              </View>
            </View>
            {!!info.hint && <Text style={[styles.hint, { color: colors.text }]}>{info.hint}</Text>}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 20, padding: 14, marginTop: 14, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  textWrap: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 13, fontWeight: '600' },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 },
  badgeText: { fontSize: 12, fontWeight: '800' },
  hint: { fontSize: 13, marginTop: 3 },
});
