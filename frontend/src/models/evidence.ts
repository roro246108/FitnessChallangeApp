export type EvidenceStatus = 'pending' | 'verified' | 'rejected';
export type UserEvidenceStatus = EvidenceStatus;

export interface Workout {
  title: string;
  duration: string;
  level: string;
}
