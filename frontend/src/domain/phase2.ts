export type ParticipantStatus = 'joined' | 'completed' | 'withdrawn';
export const UPLOAD_EVIDENCE_STATUS = 'verified' as const;

export { GOAL_CATEGORIES, GOAL_RANGES, goalPeriodFromDatabase, goalPeriodToDatabase, validateGoalInput } from './goals';
export type { DatabaseGoalPeriod, GoalCategory, GoalInputForValidation, GoalPeriod } from './goals';

export function normalizeCompletedDays(values: readonly unknown[], durationDays: number): number[] {
  if (!Number.isSafeInteger(durationDays) || durationDays < 1) return [];
  return [...new Set(values
    .filter((value): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= durationDays))]
    .sort((a, b) => a - b);
}

export function isParticipationJoinable(status: string | null | undefined): boolean {
  return status === null || status === undefined || status === 'withdrawn';
}

export function isEvidenceEligible(status: string | null | undefined): boolean {
  return status === 'joined';
}

export function validateEvidenceSelection(input: {
  mimeType?: string | null;
  fileSize?: number | null;
  selectedCount: number;
  maxPhotos: number;
  maxBytes: number;
}): string | null {
  const mimeType = input.mimeType?.trim().toLowerCase();
  const image = !!mimeType && ['image/jpeg', 'image/png', 'image/webp'].includes(mimeType);
  if (!image) return 'Choose a supported JPG, PNG, or WebP image.';
  const maxBytes = input.maxBytes;
  if (input.fileSize !== undefined && input.fileSize !== null && (!Number.isSafeInteger(input.fileSize) || input.fileSize <= 0 || input.fileSize > maxBytes)) {
    return `Choose an image larger than 0 and no more than ${Math.floor(maxBytes / (1024 * 1024))}MB.`;
  }
  if (image && input.selectedCount >= input.maxPhotos) return `You can add up to ${input.maxPhotos} photos.`;
  return null;
}

export function validateEvidenceBytes(byteLength: number, maxBytes: number): string | null {
  return Number.isSafeInteger(byteLength) && byteLength > 0 && byteLength <= maxBytes
    ? null
    : `Choose a file larger than 0 and no more than ${Math.floor(maxBytes / (1024 * 1024))}MB.`;
}

export function isCommunityEvidence(record: { visibility?: unknown }): boolean {
  return record.visibility === 'community';
}

export function isCommunityFeedEligible(record: { visibility?: unknown; status?: unknown }): boolean {
  return record.visibility === 'community' && record.status === 'verified';
}

export function canRefreshCommunityEvidenceImage(
  participantStatus: string | null | undefined,
  evidence: { challengeId?: string | null; imagePath?: string | null; visibility?: unknown; status?: unknown },
): boolean {
  return canViewChallengeCommunity(participantStatus)
    && Boolean(evidence.challengeId?.trim())
    && Boolean(evidence.imagePath?.trim())
    && isCommunityFeedEligible(evidence);
}

export function canViewChallengeCommunity(participantStatus: string | null | undefined): boolean {
  return participantStatus === 'joined' || participantStatus === 'completed';
}
