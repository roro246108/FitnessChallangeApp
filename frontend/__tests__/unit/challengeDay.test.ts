
import { effectiveChallengeStatus } from '../../src/domain/challengeDay';

describe('Challenge Status Unit Tests', () => {

  test('should return active when today is the challenge start date', () => {
    const result = effectiveChallengeStatus(
      'upcoming',
      '2026-04-10',
      '2026-04-20',
      '2026-04-10'
    );

    expect(result).toBe('active');
  });

  test('should return active on the challenge end date', () => {
    const result = effectiveChallengeStatus(
      'active',
      '2026-04-01',
      '2026-04-20',
      '2026-04-20'
    );

    expect(result).toBe('active');
  });

  test('should return completed after the challenge end date', () => {
    const result = effectiveChallengeStatus(
      'active',
      '2026-04-01',
      '2026-04-20',
      '2026-04-21'
    );

    expect(result).toBe('completed');
  });

  test('should preserve cancelled status', () => {
    const result = effectiveChallengeStatus(
      'cancelled',
      '2026-04-01',
      '2026-04-20',
      '2026-04-21'
    );

    expect(result).toBe('cancelled');
  });

});
