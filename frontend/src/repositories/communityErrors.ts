// Clear error messages for Profile, Friends & Private Challenges and
// Leaderboard & Achievements.

export const NO_SESSION = 'NO_SESSION';
export const NOT_FOUND = 'NOT_FOUND';
export const DUPLICATE_VALUE = '23505';
// The database does not have the function that was called.
export const FUNCTION_MISSING = 'PGRST202';

const SESSION_MESSAGE = 'Your session has expired. Please log in again.';

const MESSAGES: Record<string, string> = {
  [NO_SESSION]: SESSION_MESSAGE,
  PGRST301: SESSION_MESSAGE,
  PGRST303: SESSION_MESSAGE,
  [NOT_FOUND]: 'We could not find your account record. Please try again later.',
  [DUPLICATE_VALUE]: 'This value is already in use. Please choose another one.',
  '23514': 'One of the values is not allowed. Please check and try again.',
  '42501': 'Your account is not allowed to do this.',
};

export class CommunityError extends Error {
  readonly code: string;

  constructor(code: string, message?: string) {
    super(
      message ?? MESSAGES[code] ?? 'Something went wrong. Please try again.',
    );
    this.name = 'CommunityError';
    this.code = code;
  }
}

// Converts any Supabase or network failure into a CommunityError.
export function toCommunityError(error: unknown): CommunityError {
  if (error instanceof CommunityError) {
    return error;
  }

  const { code, message } = (error ?? {}) as {
    code?: unknown;
    message?: unknown;
  };

  // Browsers say "Failed to fetch"; phones say "Network request failed".
  if (typeof message === 'string' && /fetch|network/i.test(message)) {
    return new CommunityError(
      'NETWORK',
      'Network error. Check your connection and try again.',
    );
  }

  return new CommunityError(typeof code === 'string' ? code : 'UNKNOWN');
}
