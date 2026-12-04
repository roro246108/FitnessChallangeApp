import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChallengeCategory as CatalogCategory, Challenge } from '../models/ActivityModel';
import { challengeRepository } from '../repositories/challengeRepository';

export type ChallengeCategory = 'All' | CatalogCategory;
const categories: ChallengeCategory[] = ['All', 'Steps', 'Cardio', 'Strength', 'Flexibility'];
const mapCatalog = (row: Awaited<ReturnType<typeof challengeRepository.getCatalog>>[number]): Challenge => {
  return { id: row.id, title: row.title, description: row.description, category: row.category, duration: row.durationDays, day: 0, totalDays: row.durationDays, progress: 0, reward: row.rewardPoints, participants: String(row.participantCount), icon: row.category, popular: false,
    ...(row.latitude !== null && row.longitude !== null && Math.abs(row.latitude) <= 90 && Math.abs(row.longitude) <= 180 ? { location: { latitude: row.latitude, longitude: row.longitude, label: row.locationName ?? undefined } } : {}) };
};
export default function useBrowseChallengesViewModel() {
  const [catalog, setCatalog] = useState<Challenge[]>([]); const [searchQuery, setSearchQueryState] = useState('');
  const [selectedCategory, setSelectedCategoryState] = useState<ChallengeCategory>('All'); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try { setCatalog((await challengeRepository.getCatalog()).map(mapCatalog)); }
    catch (e) { console.warn('Challenge catalog load failed:', e); setError(e instanceof Error ? e.message : 'Challenges could not be loaded. Check your connection and retry.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void Promise.resolve().then(refresh); }, [refresh]);
  const challenges = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return catalog.filter((challenge) => (selectedCategory === 'All' || challenge.category === selectedCategory) && (challenge.title.toLowerCase().includes(query) || challenge.description.toLowerCase().includes(query) || challenge.category.toLowerCase().includes(query)));
  }, [catalog, searchQuery, selectedCategory]);
  const setSelectedCategory = (value: ChallengeCategory) => { if (categories.includes(value)) setSelectedCategoryState(value); else setError('Choose a valid challenge category.'); };
  const setSearchQuery = (value: string) => setSearchQueryState(value.slice(0, 100));
  return { categories, searchQuery, setSearchQuery, selectedCategory, setSelectedCategory, challenges, loading, error, refresh };
}
