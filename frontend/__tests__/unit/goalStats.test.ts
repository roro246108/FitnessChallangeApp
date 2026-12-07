
import { computeGoalStats } from '../../src/domain/goalStats';
import type { Workout } from '../../src/models/WorkoutModel';

describe('Goal Statistics Unit Tests', () => {

  test('should calculate weekly progress correctly', () => {
    const now = new Date(2026, 5, 15, 12);

    const workouts: Workout[] = [
      {
        id: 'today',
        type: 'Running',
        duration: 40,
        date: '2026-06-15',
        startTime: '08:00',
        notes: '',
        effort: 'Moderate',
        calories: 220,
      },
      {
        id: 'previous-week',
        type: 'Yoga',
        duration: 20,
        date: '2026-06-14',
        startTime: '08:00',
        notes: '',
        effort: 'Easy',
        calories: 80,
      },
    ];

    const result = computeGoalStats(
      'Week',
      workouts,
      {
        '2026-06-15': 2000,
        '2026-06-14': 1000,
      },
      7000,
      now
    );

    expect(result.steps).toEqual({
      current: 2000,
      goal: 7000,
    });

    expect(result.percent).toBe(29);
    expect(result.change).toBe(100);
  });

  test('should handle empty progress data', () => {
    const now = new Date(2026, 5, 15, 12);

    const result = computeGoalStats(
      'Week',
      [],
      {},
      null,
      now
    );

    expect(result.steps).toEqual({
      current: 0,
      goal: 70000,
    });

    expect(result.percent).toBe(0);
    expect(result.change).toBeNull();
  });

});
