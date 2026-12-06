import type { MapCoordinate } from '../domain/map';
export type { MapCoordinate } from '../domain/map';

export interface ChallengeMapProps {
  challengeTitle: string;
  challengeLocation?: MapCoordinate;
  userLocation?: MapCoordinate | null;
  liveLocations?: { userId: string; coordinate: MapCoordinate; updatedAt: string }[];
}
