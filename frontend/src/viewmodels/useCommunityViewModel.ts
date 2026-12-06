import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  evidenceRepository,
  type EvidenceRecord,
} from '../repositories/evidenceRepository';
import type { CommunityPost, Reaction, Comment } from '../data/mockCommunity';
import { imageRepository } from '../repositories/imageRepository';

export interface PostView extends CommunityPost {
  myReaction: Reaction | null;
}

const INTERACTIONS_KEY = 'fitness.community.v1';

type Interactions = Record<
  string,
  { myReaction: Reaction | null; comments: Comment[] }
>;

export default function useCommunityViewModel(challengeId: string) {
  const [posts, setPosts] = useState<EvidenceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const imageRefreshAttempts = useRef(new Set<string>());
  const requestNumber = useRef(0);

  const refresh = useCallback(async () => {
    const requestId = ++requestNumber.current;
    imageRefreshAttempts.current.clear();
    setLoading(true);
    setError('');
    setPosts([]);
    try {
      const nextPosts = await evidenceRepository.getCommunity(challengeId);
      if (requestId === requestNumber.current) setPosts(nextPosts);
    } catch (cause) {
      console.warn('Shared evidence could not be loaded:', cause);
      if (requestId === requestNumber.current) setError(cause instanceof Error ? cause.message : 'Shared evidence could not be loaded. Check your connection and retry.');
    } finally {
      if (requestId === requestNumber.current) setLoading(false);
    }
  }, [challengeId]);

  const refreshImage = useCallback(async (evidenceId: string): Promise<boolean> => {
    if (!evidenceId || imageRefreshAttempts.current.has(evidenceId)) return false;
    imageRefreshAttempts.current.add(evidenceId);
    const requestId = requestNumber.current;
    try {
      const uri = await evidenceRepository.refreshCommunityImageUrl(challengeId, evidenceId);
      if (requestId === requestNumber.current) setPosts((current) => current.map((post) => post.id === evidenceId ? { ...post, uri } : post));
      return Boolean(uri);
    } catch {
      if (requestId === requestNumber.current) setPosts((current) => current.map((post) => post.id === evidenceId ? { ...post, uri: null } : post));
      return false;
    }
  }, [challengeId]);

  const retryImage = useCallback((evidenceId: string) => {
    imageRefreshAttempts.current.delete(evidenceId);
    return refreshImage(evidenceId);
  }, [refreshImage]);

  useEffect(() => {
    void Promise.resolve().then(refresh);
    return () => { requestNumber.current += 1; };
  }, [refresh]);

  return { posts, loading, error, refresh, refreshImage, retryImage };
}
