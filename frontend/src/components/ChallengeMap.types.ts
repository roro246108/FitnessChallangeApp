export interface MapCoordinate {
  latitude: number;
  longitude: number;
  label?: string;
}

export interface ChallengeMapProps {
  challengeTitle: string;
  challengeLocation?: MapCoordinate;
  userLocation?: MapCoordinate | null;
}
