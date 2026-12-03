
import { useEffect, useMemo, useState, useCallback } from 'react';

import { getChallengesFromDatabase } from '../repositories/challengeRepository';
import type { ChallengeRecord } from '../repositories/challengeRepository';

export type ChallengeCategory = 'All' | string;

export default function useBrowseChallengesViewModel() {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] =
    useState<ChallengeCategory>('All');

  const [allChallenges, setAllChallenges] = useState<ChallengeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch real challenges from Supabase
  const loadChallenges = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const data = await getChallengesFromDatabase();
      setAllChallenges(data);
    } catch (err) {
      console.error('Failed to load challenges:', err);
      setError('We could not load challenges. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch challenges when the screen opens
  useEffect(() => {
    const loadTimer = setTimeout(() => {
      void loadChallenges();
    }, 0);

    return () => clearTimeout(loadTimer);
  }, [loadChallenges]);

  // Get categories dynamically from the database
  const categories = useMemo<ChallengeCategory[]>(() => {
    const uniqueCategories = [
      ...new Set(allChallenges.map((challenge) => challenge.category)),
    ];

    return ['All', ...uniqueCategories];
  }, [allChallenges]);

  // Search and filter real database records
  const challenges = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return allChallenges.filter((challenge) => {
      const matchesCategory =
        selectedCategory === 'All' ||
        challenge.category === selectedCategory;

      const matchesSearch =
        challenge.title.toLowerCase().includes(query) ||
        challenge.description.toLowerCase().includes(query) ||
        challenge.category.toLowerCase().includes(query);

      return matchesCategory && matchesSearch;
    });
  }, [allChallenges, searchQuery, selectedCategory]);

  // Return ViewModel data and functions
  return {
    categories,
    searchQuery,
    setSearchQuery,
    selectedCategory,
    setSelectedCategory,
    challenges,
    loading,
    error,
    loadChallenges,
  };
}
