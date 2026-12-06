import { useMemo } from 'react';
import { imageRepository } from '../repositories/imageRepository';

export default function useOnboardingViewModel() {
  const imageUrl = useMemo(() => imageRepository.getOnboardingImageUrl(), []);
  return { imageUrl };
}
