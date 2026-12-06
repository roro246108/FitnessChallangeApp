export const MAX_EVIDENCE_IMAGE_BYTES = 5 * 1024 * 1024;
export type EvidenceMediaType = 'image';

const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function evidenceMimeTypeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'image/png';
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
  return null;
}

export function createEvidenceStoragePath(
  userId: string,
  challengeId: string,
  mimeType: string,
  timestamp = Date.now(),
  randomValue = Math.random(),
): string {
  if (!evidenceMediaTypeForMime(mimeType) || !userId.trim() || !challengeId.trim()
    || !Number.isSafeInteger(timestamp) || timestamp < 0 || !Number.isFinite(randomValue) || randomValue < 0 || randomValue >= 1) {
    throw new Error('A valid owner, challenge, image type, and timestamp are required to create an evidence path.');
  }
  const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const safeChallengeId = challengeId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const randomSuffix = Math.floor(randomValue * (36 ** 7)).toString(36).padStart(7, '0');
  return `${userId}/${safeChallengeId}/${timestamp}-${randomSuffix}.${extension}`;
}
export function evidenceMediaTypeForMime(mimeType: string | null | undefined): EvidenceMediaType | null {
  const normalized = mimeType?.trim().toLowerCase();
  return normalized && IMAGE_MIME_TYPES.has(normalized) ? 'image' : null;
}

export function validateEvidenceMedia(input: { mimeType?: string | null; fileSize?: number | null; maxImageBytes?: number }): string | null {
  if (!evidenceMediaTypeForMime(input.mimeType)) return 'Choose a supported JPG, PNG, or WebP image.';
  const maxBytes = input.maxImageBytes ?? MAX_EVIDENCE_IMAGE_BYTES;
  if (input.fileSize != null && (!Number.isSafeInteger(input.fileSize) || input.fileSize <= 0 || input.fileSize > maxBytes)) {
    return `Choose an image larger than 0 and no more than ${Math.floor(maxBytes / (1024 * 1024))}MB.`;
  }
  return null;
}
