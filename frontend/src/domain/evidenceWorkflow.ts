export class EvidenceCleanupPendingError extends Error {
  readonly path: string;
  readonly originalError: unknown;
  readonly cleanupError: unknown;

  constructor(path: string, originalError: unknown, cleanupError: unknown) {
    super('Evidence metadata could not be saved and its uploaded photo could not be cleaned up yet. Retry cleanup or retry this upload.');
    this.name = 'EvidenceCleanupPendingError';
    this.path = path;
    this.originalError = originalError;
    this.cleanupError = cleanupError;
  }
}

export async function saveEvidenceWithCleanup<T>(
  path: string,
  saveMetadata: () => Promise<T>,
  deleteObject: (path: string) => Promise<void>,
): Promise<T> {
  try {
    return await saveMetadata();
  } catch (originalError) {
    try {
      await deleteObject(path);
    } catch (cleanupError) {
      throw new EvidenceCleanupPendingError(path, originalError, cleanupError);
    }
    throw originalError;
  }
}

export async function deleteEvidenceObjectThenMetadata(
  path: string | null,
  deleteObject: (path: string) => Promise<void>,
  deleteMetadata: () => Promise<void>,
): Promise<void> {
  if (path) await deleteObject(path);
  await deleteMetadata();
}
