import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import BrowseChallengesScreen from '../../src/screens/BrowseChallengesScreen';
import { lightColors } from '../../src/theme/Color';
import {
  getChallengesFromDatabase,
  type ChallengeRecord,
} from '../../src/repositories/challengeRepository';

jest.mock('../../src/repositories/challengeRepository', () => ({
  getChallengesFromDatabase: jest.fn(),
}));

jest.mock('../../src/components/BrandHeader', () => {
  const ReactModule = require('react');
  const Native = require('react-native');
  return () => ReactModule.createElement(
    Native.View,
    null,
    ReactModule.createElement(Native.Text, null, 'Brand Header'),
  );
});

jest.mock('../../src/components/BottomNav', () => {
  const ReactModule = require('react');
  const Native = require('react-native');
  return () => ReactModule.createElement(
    Native.View,
    null,
    ReactModule.createElement(Native.Text, null, 'Bottom Navigation'),
  );
});

const challengeFixtures: ChallengeRecord[] = [
  {
    id: 'challenge-steps-1',
    title: 'Daily Step Streak',
    description: 'Walk every day and build a lasting habit.',
    category: 'Steps',
    duration_days: 14,
    goal_value: 8000,
    goal_unit: 'steps per day',
    rules: 'Record at least 8,000 steps each day.',
    reward_points: 120,
    image_url: null,
    start_date: '2026-12-01',
    end_date: '2026-12-14',
    status: 'active',
    participant_count: 32,
  },
  {
    id: 'challenge-cardio-1',
    title: 'Cardio Comeback',
    description: 'Complete regular cardio sessions this month.',
    category: 'Cardio',
    duration_days: 30,
    goal_value: 20,
    goal_unit: 'sessions',
    rules: 'Complete 20 cardio sessions.',
    reward_points: 250,
    image_url: null,
    start_date: '2026-12-01',
    end_date: '2026-12-30',
    status: 'active',
    participant_count: 18,
  },
];

const onBack = jest.fn();
const onNavigate = jest.fn();
const onOpenChallenge = jest.fn();

async function renderScreen() {
  return render(
    <BrowseChallengesScreen
      colors={lightColors}
      darkMode={false}
      onBack={onBack}
      onNavigate={onNavigate}
      onOpenChallenge={onOpenChallenge}
    />,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('BrowseChallengesScreen', () => {
  it('shows challenges after successful loading', async () => {
    jest.mocked(getChallengesFromDatabase).mockResolvedValue(challengeFixtures);

    await renderScreen();

    expect(await screen.findByText('Daily Step Streak')).toBeTruthy();
    expect(screen.getByText('Cardio Comeback')).toBeTruthy();
    expect(getChallengesFromDatabase).toHaveBeenCalledTimes(1);
  });

  it('filters challenges by the search query', async () => {
    jest.mocked(getChallengesFromDatabase).mockResolvedValue(challengeFixtures);
    await renderScreen();

    await screen.findByText('Daily Step Streak');
    await fireEvent.changeText(screen.getByLabelText('Search challenges'), 'cardio');

    expect(screen.getByText('Cardio Comeback')).toBeTruthy();
    expect(screen.queryByText('Daily Step Streak')).toBeNull();
  });

  it('filters challenges by the selected category', async () => {
    jest.mocked(getChallengesFromDatabase).mockResolvedValue(challengeFixtures);
    await renderScreen();

    await screen.findByText('Daily Step Streak');
    await fireEvent.press(screen.getAllByText('Steps')[0]);

    expect(screen.getByText('Daily Step Streak')).toBeTruthy();
    expect(screen.queryByText('Cardio Comeback')).toBeNull();
  });

  it('opens the selected challenge by its ID', async () => {
    jest.mocked(getChallengesFromDatabase).mockResolvedValue(challengeFixtures);
    await renderScreen();

    await fireEvent.press(await screen.findByLabelText('View details for Cardio Comeback'));

    expect(onOpenChallenge).toHaveBeenCalledWith('challenge-cardio-1');
  });

  it('displays a loading error and retries the repository request', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.mocked(getChallengesFromDatabase)
      .mockRejectedValueOnce(new Error('network unavailable'))
      .mockResolvedValueOnce(challengeFixtures);

    await renderScreen();

    expect(await screen.findByText('Unable to load challenges')).toBeTruthy();
    expect(screen.getByText('We could not load challenges. Check your connection and try again.')).toBeTruthy();

    await fireEvent.press(screen.getByText('Try Again'));

    await waitFor(() => {
      expect(screen.getByText('Daily Step Streak')).toBeTruthy();
    });
    expect(getChallengesFromDatabase).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });
});
