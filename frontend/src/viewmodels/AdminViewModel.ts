import { useCallback, useEffect, useState } from 'react';
import { completionRate, validateChallenge } from '../models/AdminModel';
import type {
  AccountReport, AdminChallenge, AdminProfile, AdminUser, ChallengeForm,
  ChallengeSummary, FormErrors, Participation, PendingReport, UserFilter, UserSummary,
} from '../models/AdminModel';
import { adminRepository } from '../repositories/adminRepository';
import { getCurrentChallengeLocation } from '../services/supabase/locationService';
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export default function useAdminViewModel(enabled = true) {
  const [admin, setAdmin] = useState<AdminProfile>({ name: 'Admin', role: 'Administrator' });
  const [challenges, setChallenges] = useState<AdminChallenge[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [reports, setReports] = useState<AccountReport[]>([]);
  const [participation, setParticipation] = useState<Participation[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [requestedFilter, setRequestedFilter] = useState<UserFilter | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [profile, challengeRows, userRows, reportRows, participationRows] = await Promise.all([
        adminRepository.getCurrentAdmin(),
        adminRepository.getChallenges(),
        adminRepository.getUsers(),
        adminRepository.getReports(),
        adminRepository.getParticipation(),
      ]);
      setAdmin({ name: profile.name, role: 'Administrator', imageUri: profile.imageUri });
      setChallenges(challengeRows);
      setUsers(userRows);
      setReports(reportRows);
      setParticipation(participationRows);
    } catch (loadError) {
      const message = messageOf(loadError);
      setError(message);
      setFeedback(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (enabled) void Promise.resolve().then(refresh);
  }, [enabled, refresh]);

  function saveChallenge(form: ChallengeForm, id?: string): FormErrors {
    const errors = validateChallenge(form);
    if (Object.keys(errors).length) return errors;
    setSaving(true);
    const request = id
      ? adminRepository.updateChallenge(id, form)
      : adminRepository.createChallenge(form);
    request
      .then(saved => {
        setChallenges(current =>
          id ? current.map(item => (item.id === id ? saved : item)) : [saved, ...current],
        );
        setFeedback(id ? 'Challenge updated.' : 'Challenge created.');
      })
      .catch(saveError => setFeedback(messageOf(saveError)))
      .finally(() => setSaving(false));
    return {};
  }

  async function deleteChallenge(id: string) {
    try {
      await adminRepository.deleteChallenge(id);
      setChallenges(current => current.filter(item => item.id !== id));
      setParticipation(current => current.filter(item => item.challengeId !== id));
      setFeedback('Challenge and its participation entries deleted.');
    } catch (deleteError) {
      setFeedback(messageOf(deleteError));
    }
  }

  async function changeUserStatus(id: string, status: AdminUser['status']) {
    try {
      await adminRepository.setUserStatus(id, status);
      setUsers(current => current.map(user => (user.id === id ? { ...user, status } : user)));
      setFeedback(`Account ${status.toLowerCase()}.`);
    } catch (statusError) {
      setFeedback(messageOf(statusError));
    }
  }

  async function reviewReport(id: string, adminNote?: string) {
    try {
      await adminRepository.markReportReviewed(id, adminNote);
      setReports(current =>
        current.map(report => (report.id === id ? { ...report, reviewed: true } : report)),
      );
      setFeedback('Report marked as reviewed. Account status is unchanged.');
    } catch (reviewError) {
      setFeedback(messageOf(reviewError));
    }
  }

  const completed = participation.filter(item => item.completed).length;
  const pendingReports: PendingReport[] = reports
    .filter(report => !report.reviewed)
    .map(report => ({
      id: report.id,
      userName: users.find(user => user.id === report.userId)?.name ?? 'Unknown user',
      reason: report.reason,
      date: report.date,
    }));
  const challengeSummaries: ChallengeSummary[] = challenges.map(challenge => {
    const entries = participation.filter(item => item.challengeId === challenge.id);
    const completedEntries = entries.filter(item => item.completed).length;
    return {
      id: challenge.id,
      title: challenge.title,
      status: challenge.status,
      startDate: challenge.startDate,
      endDate: challenge.endDate,
      entries: entries.length,
      completed: completedEntries,
      completionRate: completionRate(completedEntries, entries.length),
    };
  });
  const entriesPerUser = users.map(
    user => participation.filter(item => item.userId === user.id).length,
  );
  const completionByChallenge = challengeSummaries.map(item => item.completionRate);
  const participants = new Set(participation.map(item => item.userId)).size;
  const stats = {
    totalUsers: users.length,
    suspendedUsers: users.filter(user => user.status === 'Suspended').length,
    activeUsers: users.filter(user => user.status === 'Active').length,
    totalChallenges: challenges.length,
    activeChallenges: challenges.filter(item => item.status === 'Active').length,
    completedChallenges: challenges.filter(item => item.status === 'Completed').length,
    entries: participation.length,
    participants,
    participationRate: completionRate(participants, users.length),
    completed,
    inProgress: participation.length - completed,
    inProgressRate: completionRate(participation.length - completed, participation.length),
    completionRate: completionRate(completed, participation.length),
    pendingReports: pendingReports.length,
    reviewedReports: reports.length - pendingReports.length,
  };

  function getVisibleUsers(query: string, filter: UserFilter): UserSummary[] {
    const search = query.trim().toLowerCase();
    return users
      .filter(user =>
        (user.name.toLowerCase().includes(search) || user.email.toLowerCase().includes(search)) &&
        (filter !== 'Reported Accounts' || reports.some(report => report.userId === user.id))
      )
      .map(user => {
        const entries = participation.filter(entry => entry.userId === user.id);
        const userCompleted = entries.filter(entry => entry.completed).length;
        return {
          user,
          entries: entries.length,
          completed: userCompleted,
          completionRate: completionRate(userCompleted, entries.length),
          reports: reports.filter(report => report.userId === user.id),
        };
      });
  }
  function getReportedUserName(userId: string): string {
    return users.find(user => user.id === userId)?.name ?? 'Unknown user';
  }
  function showReportedAccounts() {
    setRequestedFilter('Reported Accounts');
  }
  return {
    admin,
    challenges, users, reports, participation, feedback, stats,
    pendingReports, challengeSummaries, entriesPerUser, completionByChallenge, requestedFilter,
    loading, saving, error, refresh,
    clearFeedback: () => setFeedback(''),
    clearRequestedFilter: () => setRequestedFilter(null),
    showReportedAccounts, getVisibleUsers, getReportedUserName,
    saveChallenge, deleteChallenge, changeUserStatus, reviewReport,
        // Device feature: reads the phone's GPS for the challenge form.
    getChallengeLocation: getCurrentChallengeLocation,
  };
}
export type AdminViewModel = ReturnType<typeof useAdminViewModel>;
