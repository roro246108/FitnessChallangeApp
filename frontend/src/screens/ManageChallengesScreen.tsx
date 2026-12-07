import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AdminButton, AdminCard, AdminInput, AdminLayout, AdminModal, AdminText, ConfirmModal, EmptyState, StatusBadge } from '../components/admin/AdminComponents';
import type { AdminScreenProps } from '../components/admin/AdminComponents';
import { emptyChallengeForm } from '../models/AdminModel';
import type { AdminChallenge, ChallengeForm, ChallengeStatus, FormErrors } from '../models/AdminModel';
import { formatCoordinates } from '../services/supabase/locationService';

const statuses: ChallengeStatus[] = ['Upcoming', 'Active', 'Completed', 'Cancelled'];
// Form fields typed by the admin (status and coordinates are set by buttons).
type TextField = 'title' | 'description' | 'goal' | 'unit' | 'rewardPoints' | 'startDate' | 'endDate' | 'locationName';

export default function ManageChallengesScreen(props: AdminScreenProps) {
  const { colors, vm } = props;
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string>();
  const [form, setForm] = useState<ChallengeForm>(emptyChallengeForm);
  const [errors, setErrors] = useState<FormErrors>({});
  const [deleting, setDeleting] = useState<AdminChallenge | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState('');
  function openForm(challenge?: AdminChallenge) {
    setEditingId(challenge?.id);
    setForm(challenge ? {
      title: challenge.title,
      description: challenge.description,
      goal: String(challenge.goal),
      unit: challenge.unit,
      rewardPoints: String(challenge.rewardPoints),
      startDate: challenge.startDate,
      endDate: challenge.endDate,
      status: challenge.status,
      latitude: challenge.latitude ?? null,
      longitude: challenge.longitude ?? null,
      locationName: challenge.locationName ?? '',
    } : { ...emptyChallengeForm });
    setErrors({});
    setLocationMessage('');
    setFormOpen(true);
  }
  function updateField(field: TextField, value: string) {
    setForm(current => ({ ...current, [field]: value }));
    setErrors(current => {
      const remainingErrors = { ...current };
      delete remainingErrors[field];
      return remainingErrors;
    });
  }
  // Device feature: asks for permission, then fills the location from the phone's GPS.
  async function fillMyLocation() {
    setLocating(true);
    setLocationMessage('Finding your location…');
    const result = await vm.getChallengeLocation();
    setLocating(false);
    if (!result.ok) {
      setLocationMessage(result.message);
      return;
    }
    const { latitude, longitude, locationName } = result.location;
    setForm(current => ({ ...current, latitude, longitude, locationName }));
    setErrors(current => {
      const remainingErrors = { ...current };
      delete remainingErrors.locationName;
      return remainingErrors;
    });
    setLocationMessage('Location added. You can edit the name below.');
  }
  function clearLocation() {
    setForm(current => ({ ...current, latitude: null, longitude: null, locationName: '' }));
    setErrors(current => {
      const remainingErrors = { ...current };
      delete remainingErrors.locationName;
      return remainingErrors;
    });
    setLocationMessage('Location removed.');
  }
  function save() {
    const validationErrors = vm.saveChallenge(form, editingId);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length === 0) setFormOpen(false);
  }
  const hasLocation = form.latitude !== null && form.longitude !== null;
  return <AdminLayout {...props} screen="Manage Challenges" subtitle="Build goals your community can grow with.">
    <AdminButton colors={colors} title="+ Create Challenge" variant="lime" onPress={() => openForm()} />
    <AdminText colors={colors}>{vm.loading ? 'Loading challenges…' : `${vm.challenges.length} challenges`}</AdminText>
    {!vm.loading && !vm.challenges.length && <EmptyState colors={colors} message="Create your first challenge using the button above." />}
    {vm.challenges.map(challenge => <AdminCard key={challenge.id} colors={colors}>
      <StatusBadge colors={colors} label={challenge.status} />
      <AdminText colors={colors} heading>{challenge.title}</AdminText>
      <AdminText colors={colors}>{challenge.description}</AdminText>
      <AdminText colors={colors}>Goal: {challenge.goal.toLocaleString()} {challenge.unit}</AdminText>
      <AdminText colors={colors}>Reward: {challenge.rewardPoints} points</AdminText>
      <AdminText colors={colors}>{challenge.startDate} → {challenge.endDate}</AdminText>
      {challenge.latitude != null && challenge.longitude != null && (
        <AdminText colors={colors}>📍 {challenge.locationName || formatCoordinates(challenge.latitude, challenge.longitude)}</AdminText>
      )}
      <View style={styles.actions}>
        <AdminButton colors={colors} title="Edit challenge" onPress={() => openForm(challenge)} />
        <AdminButton colors={colors} title="Delete" variant="secondary" onPress={() => setDeleting(challenge)} />
      </View>
    </AdminCard>)}
    {formOpen && <AdminModal colors={colors} title={editingId ? 'Edit challenge' : 'Create challenge'} onClose={() => setFormOpen(false)}>
      <AdminText colors={colors}>Fields are required unless marked optional. Dates use YYYY-MM-DD.</AdminText>
      <AdminInput colors={colors} label="Title" value={form.title} error={errors.title} onChangeText={value => updateField('title', value)} />
      <AdminInput colors={colors} label="Description" multiline value={form.description} error={errors.description} onChangeText={value => updateField('description', value)} />
      <AdminInput colors={colors} label="Goal value" keyboardType="decimal-pad" value={form.goal} error={errors.goal} onChangeText={value => updateField('goal', value)} />
      <AdminInput colors={colors} label="Goal unit" placeholder="steps per day" value={form.unit} error={errors.unit} onChangeText={value => updateField('unit', value)} />
      <AdminInput colors={colors} label="Reward points" keyboardType="number-pad" value={form.rewardPoints} error={errors.rewardPoints} onChangeText={value => updateField('rewardPoints', value)} />
      <AdminInput colors={colors} label="Start date (YYYY-MM-DD)" autoCapitalize="none" placeholder="2026-11-01" value={form.startDate} error={errors.startDate} onChangeText={value => updateField('startDate', value)} />
      <AdminInput colors={colors} label="End date (YYYY-MM-DD)" autoCapitalize="none" placeholder="2026-11-30" value={form.endDate} error={errors.endDate} onChangeText={value => updateField('endDate', value)} />
      <AdminText colors={colors} heading>Location (optional)</AdminText>
      <AdminText colors={colors}>{hasLocation ? `📍 ${formatCoordinates(form.latitude as number, form.longitude as number)}` : 'No location added.'}</AdminText>
      <View style={styles.actions}>
        <AdminButton colors={colors} title={locating ? 'Finding location…' : '📍 Use my location'} onPress={() => { if (!locating) void fillMyLocation(); }} />
        {hasLocation && <AdminButton colors={colors} title="Remove location" variant="secondary" onPress={clearLocation} />}
      </View>
      {locationMessage ? <AdminText colors={colors}>{locationMessage}</AdminText> : null}
      {hasLocation && <AdminInput colors={colors} label="Location name" placeholder="Zamalek, Cairo" value={form.locationName} error={errors.locationName} onChangeText={value => updateField('locationName', value)} />}
      {!hasLocation && errors.locationName ? <AdminText colors={colors}>⚠ {errors.locationName}</AdminText> : null}
      <AdminText colors={colors}>Status: {form.status}</AdminText>
      <View style={styles.actions}>{statuses.map(status => <AdminButton key={status} colors={colors} title={`${form.status === status ? '✓ ' : ''}${status}`} variant={form.status === status ? 'primary' : 'secondary'} onPress={() => setForm(current => ({ ...current, status }))} />)}</View>
      {Object.keys(errors).length > 0 && <AdminText colors={colors}>⚠ Please correct the highlighted fields above.</AdminText>}
      <AdminButton colors={colors} title={vm.saving ? 'Saving…' : 'Save challenge'} onPress={save} />
    </AdminModal>}
    {deleting && <ConfirmModal colors={colors} title="Delete challenge?" message={`Delete “${deleting.title}” and its participation entries? This cannot be undone.`} action="Confirm deletion" onClose={() => setDeleting(null)} onConfirm={() => { void vm.deleteChallenge(deleting.id); setDeleting(null); }} />}
  </AdminLayout>;
}
const styles = StyleSheet.create({ actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 } });
