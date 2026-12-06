export const GOAL_RANGES = ['Day', 'Week', 'Month'] as const;
export type GoalPeriod = (typeof GOAL_RANGES)[number];
export const GOAL_CATEGORIES = ['Steps', 'Cardio', 'Strength', 'Flexibility', 'Water'] as const;
export type GoalCategory = (typeof GOAL_CATEGORIES)[number];
export type GoalDateState = 'upcoming' | 'active' | 'completed' | 'expired';
export type GoalFilter = 'All' | 'Active' | 'Upcoming' | 'Completed' | 'Expired';
export const GOAL_FILTERS: GoalFilter[] = ['All', 'Active', 'Upcoming', 'Completed', 'Expired'];
export const CATEGORY_UNIT: Record<GoalCategory, string> = { Steps: 'steps', Cardio: 'min', Strength: 'reps', Flexibility: 'min', Water: 'glasses' };
export const MANUAL_PROGRESS_AMOUNT: Record<GoalCategory, number> = { Steps: 1000, Cardio: 10, Strength: 10, Flexibility: 5, Water: 1 };
export interface NewGoalInput { title: string; category: GoalCategory; target: number; period: GoalPeriod }
export type DatabaseGoalPeriod = 'day' | 'week' | 'month';
const TO_DATABASE: Record<GoalPeriod, DatabaseGoalPeriod> = { Day: 'day', Week: 'week', Month: 'month' };
const FROM_DATABASE: Record<DatabaseGoalPeriod, GoalPeriod> = { day: 'Day', week: 'Week', month: 'Month' };
export function goalPeriodToDatabase(period: GoalPeriod): DatabaseGoalPeriod {
  const mapped = TO_DATABASE[period];
  if (!mapped) throw new Error('Choose a valid goal period.');
  return mapped;
}
export function goalPeriodFromDatabase(value: unknown): GoalPeriod {
  if (typeof value !== 'string' || !(value in FROM_DATABASE)) throw new Error('A saved goal has an unsupported period.');
  return FROM_DATABASE[value as DatabaseGoalPeriod];
}
export interface GoalInputForValidation { title: string; category: unknown; period: unknown; target: number }
export function isValidGoalDateRange(startDate: string, endDate: string | null): boolean {
  const validKey = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  };
  return validKey(startDate) && (endDate === null || (validKey(endDate) && endDate >= startDate));
}

export function getGoalDateState(input: {
  startDate: string;
  endDate: string | null;
  current: number;
  target: number;
  today: string;
}): GoalDateState {
  if (input.current >= input.target) return 'completed';
  if (!isValidGoalDateRange(input.startDate, input.endDate) || !/^\d{4}-\d{2}-\d{2}$/.test(input.today)) return 'expired';
  if (input.today < input.startDate) return 'upcoming';
  if (input.endDate !== null && input.today > input.endDate) return 'expired';
  return 'active';
}

export function validateGoalInput(input: GoalInputForValidation): string | null {
  if (typeof input.title !== 'string' || input.title.trim().length < 2) return 'Give your goal a name (at least 2 characters).';
  if (!GOAL_CATEGORIES.includes(input.category as GoalCategory) || !GOAL_RANGES.includes(input.period as GoalPeriod)) return 'Choose a valid goal category and period.';
  if (!Number.isSafeInteger(input.target) || input.target <= 0) return 'Enter a whole target number greater than 0.';
  return null;
}
