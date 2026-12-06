import { isValidMapCoordinate } from './map';

export interface LiveLocationFreshnessInput {
  latitude: number;
  longitude: number;
  updatedAt: string;
  expiresAt: string;
}

export function isLiveLocationFresh(location: LiveLocationFreshnessInput, now = Date.now()): boolean {
  const updated = Date.parse(location.updatedAt);
  const expires = Date.parse(location.expiresAt);
  return isValidMapCoordinate(location)
    && Number.isFinite(updated)
    && Number.isFinite(expires)
    && updated <= now + 30_000
    && updated >= now - 90_000
    && expires > now;
}
