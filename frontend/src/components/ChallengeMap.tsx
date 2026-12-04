// TypeScript's standard resolver uses this fallback; Metro selects the native
// or Web sibling before this module for Android/iOS and browser bundles.
export { default } from './ChallengeMap.native';
export type { ChallengeMapProps, MapCoordinate } from './ChallengeMap.types';
