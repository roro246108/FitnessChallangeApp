export interface MapCoordinate {
  latitude: number;
  longitude: number;
  label?: string;
}

export function isValidMapCoordinate(value: MapCoordinate): boolean {
  return Number.isFinite(value.latitude) && Number.isFinite(value.longitude)
    && Math.abs(value.latitude) <= 90 && Math.abs(value.longitude) <= 180;
}
