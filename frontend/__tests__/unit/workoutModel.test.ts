
import { estimateCalories } from '../../src/models/WorkoutModel';

describe('Workout Calories Unit Tests', () => {

  test('should calculate calories for intense running', () => {
    const result = estimateCalories('Running', 30, 'Intense');

    expect(result).toBe(312);
  });

  test('should return zero calories for zero duration', () => {
    const result = estimateCalories('Yoga', 0, 'Moderate');

    expect(result).toBe(0);
  });

});
