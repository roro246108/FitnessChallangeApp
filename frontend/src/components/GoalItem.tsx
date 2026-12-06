
import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';

import type { Colors } from '../theme/Color';
import type { Goal } from '../viewmodels/useMyGoalsViewModel';
import { MANUAL_PROGRESS_AMOUNT } from '../viewmodels/useMyGoalsViewModel';
import { CATEGORY_IMAGE, INK } from '../data/goalMeta';
import type { GoalDateState } from '../domain/goals';

interface Props {
  goal: Goal;
  dateState: GoalDateState;
    imageUrl: string | null;
  colors: Colors;
  onAdd: () => void;
  onEdit: () => void;
  onDelete: () => void;
  disabled?: boolean;
}

export default function GoalItem({
  goal,
  dateState,
  imageUrl,
  colors,
  onAdd,
  onEdit,
  onDelete,
  disabled = false,
}: Props) {
const done = dateState === 'completed';
const canAdd = dateState === 'active';
const stateLabel =
  dateState[0].toUpperCase() + dateState.slice(1);

const [failedImageUrl, setFailedImageUrl] =
  useState<string | null>(null);
  const pct =
    goal.target > 0
      ? Math.min(Math.max(goal.current / goal.target, 0), 1)
      : 0;

  const percentage = Math.round(pct * 100);
  const remaining = Math.max(goal.target - goal.current, 0);
  const isWater = goal.category === 'Water';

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
      <View style={styles.top}>
        {imageUrl && imageUrl !== failedImageUrl ? (
          <Image
            source={{ uri: imageUrl }}
            style={styles.goalImage}
            resizeMode="cover"
            accessibilityLabel={`${goal.category} photo`}
            onError={() => setFailedImageUrl(imageUrl)}
          />
        ) : (
          <View style={[styles.goalImage, styles.goalImageFallback]} accessibilityLabel={`${goal.category} icon`}>
            <Text style={styles.goalImageFallbackText}>{CATEGORY_ICON[goal.category]}</Text>
          </View>
        )}

        <View style={styles.info}>
          <Text
            style={[styles.title, { color: colors.text }]}
            numberOfLines={2}
          >
            {goal.title}
          </Text>

          <Text style={[styles.sub, { color: colors.muted }]}>
            {goal.current.toLocaleString('en-US')} /{' '}
            {goal.target.toLocaleString('en-US')} {goal.unit}
          </Text>
          <Text style={[styles.stateLabel, { color: done ? colors.lime : dateState === 'active' ? colors.primary : colors.muted }]}>
            {stateLabel} · {goal.startDate}{goal.endDate ? ` – ${goal.endDate}` : ' onward'}
          </Text>
        </View>

        <View style={styles.rightActions}>
          <Text
            style={[
              styles.percentage,
              { color: done ? colors.lime : colors.primary },
            ]}
          >
            {percentage}%
          </Text>

          <View style={styles.iconActions}>
            <TouchableOpacity
              onPress={onEdit}
              disabled={disabled}
              style={styles.iconBtn}
              accessibilityLabel="Edit goal"
              hitSlop={6}
            >
              <Feather
                name="edit-2"
                size={17}
                color={colors.muted}
              />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={onDelete}
              disabled={disabled}
              style={styles.iconBtn}
              accessibilityLabel="Delete goal"
              hitSlop={6}
            >
              <Feather
                name="trash-2"
                size={17}
                color={colors.muted}
              />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <View
        style={[
          styles.track,
          { backgroundColor: colors.track },
        ]}
      >
        <View
          style={[
            styles.fill,
            {
              width: `${percentage}%`,
              backgroundColor: done
                ? colors.lime
                : colors.primary,
            },
          ]}
        />
      </View>

      <View style={styles.bottomRow}>
        <View style={styles.remaining}>
          <Feather
            name={done ? 'check-circle' : 'target'}
            size={15}
            color={done ? colors.lime : colors.lavender}
          />
          <Text
            style={[
              styles.remainingText,
              { color: done ? colors.lime : colors.muted },
            ]}
            numberOfLines={2}
          >
            {done
              ? 'Goal completed!'
              : dateState === 'upcoming'
                ? `Starts ${goal.startDate}`
                : dateState === 'expired'
                  ? `Ended ${goal.endDate ?? 'previously'}`
                  : `${remaining.toLocaleString('en-US')} ${goal.unit} left`}
          </Text>
        </View>

        <TouchableOpacity
          onPress={onAdd}
          disabled={disabled || !canAdd}
          activeOpacity={0.8}
          accessibilityLabel={
            `Log ${MANUAL_PROGRESS_AMOUNT[goal.category]} ${goal.unit}`
          }
          style={[
            styles.actionBtn,
            {
              backgroundColor: done
                ? colors.track
                : isWater
                  ? 'transparent'
                  : colors.primary,
              borderColor: done
                ? colors.track
                : colors.primary,
              borderWidth: isWater && !done ? 1 : 0,
              opacity: canAdd ? 1 : 0.65,
            },
          ]}
        >
          <Feather
            name={done ? 'check' : 'plus'}
            size={15}
            color={
              done
                ? colors.muted
                : isWater
                  ? colors.primary
                  : '#FFFFFF'
            }
          />
          <Text
            style={[
              styles.actionText,
              {
                color: done
                  ? colors.muted
                  : isWater
                    ? colors.primary
                    : '#FFFFFF',
              },
            ]}
          >
            {done
              ? 'Completed'
              : !canAdd
                ? stateLabel
                : `Log +${MANUAL_PROGRESS_AMOUNT[goal.category]} ${goal.unit}`}
          </Text>
        </TouchableOpacity>
      </View>

      {done && (
        <View style={styles.completedMessage}>
          <Feather
            name="check-circle"
            size={14}
            color={INK}
          />
          <Text style={styles.completedText}>
            Completed · Great job!
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 10,
    marginBottom: 12,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  goalImage: {
    width: 92,
    height: 92,
    borderRadius: 14,
    backgroundColor: '#241C40',
  },
  goalImageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalImageFallbackText: {
    fontSize: 30,
  },
  info: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  title: {
    fontSize: 14,
    fontWeight: '800',
  },
  sub: {
    fontSize: 11,
    marginTop: 5,
  },
  stateLabel: { fontSize: 10, fontWeight: '700', marginTop: 4 },
  rightActions: {
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
  },
  percentage: {
    fontSize: 16,
    fontWeight: '800',
  },
  iconActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBtn: {
    padding: 5,
  },
  track: {
    height: 8,
    borderRadius: 5,
    marginTop: 11,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 5,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  remaining: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  remainingText: {
    fontSize: 11,
    flexShrink: 1,
  },
  actionBtn: {
    minWidth: 112,
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  actionText: {
    fontSize: 11,
    fontWeight: '700',
  },
  markDone: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 9,
    paddingVertical: 3,
  },
  markDoneText: {
    fontSize: 11,
    fontWeight: '600',
  },
  completedMessage: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 9,
  },
  completedText: {
    color: '#CDFF7E',
    fontSize: 11,
    fontWeight: '700',
  },
});
