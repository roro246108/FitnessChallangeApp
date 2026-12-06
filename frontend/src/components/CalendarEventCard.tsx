import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../theme/useTheme';
import { CALENDAR_EVENT_DURATIONS_MINUTES, CALENDAR_EVENT_REMINDERS_MINUTES, validateCalendarEventInput } from '../domain/calendar';
import {
  connectGoogleCalendar, deleteCalendarEvent, disconnectGoogleCalendar,
  getCalendarStatus, saveCalendarEvent,
  type CalendarEventPayload, type CalendarSourceType,
} from '../integrations/google/calendar/calendarService';

interface Props { sourceType: CalendarSourceType; sourceId: string; title: string; }
const DURATIONS = CALENDAR_EVENT_DURATIONS_MINUTES;
const REMINDERS = CALENDAR_EVENT_REMINDERS_MINUTES;
const asDate = (value?: string) => value && Number.isFinite(new Date(value).getTime()) ? new Date(value) : null;

export default function CalendarEventCard({ sourceType, sourceId, title }: Props) {
  const { colors } = useTheme();
  const [connected, setConnected] = useState(false);
  const [connectedEmail, setConnectedEmail] = useState<string | null>(null);
  const [event, setEvent] = useState<CalendarEventPayload | null>(null);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [startAt, setStartAt] = useState(() => { const date = new Date(); date.setMinutes(0, 0, 0); date.setHours(date.getHours() + 1); return date; });
  const [duration, setDuration] = useState(30);
  const [reminder, setReminder] = useState(10);
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);
  const [formVisible, setFormVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    try {
      const status = await getCalendarStatus(sourceType, sourceId);
      setConnected(status.connected);
      setConnectedEmail(status.email);
      setEvent(status.event);
      setSyncStatus(status.syncStatus);
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Calendar status is unavailable.'); }
  }, [sourceId, sourceType]);
  useEffect(() => { void Promise.resolve().then(refresh); }, [refresh]);

  const connect = async () => {
    setBusy(true); setError(''); setMessage('');
    try { await connectGoogleCalendar(); await refresh(); setMessage('Google Calendar connected.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Google Calendar could not connect.'); }
    finally { setBusy(false); }
  };
  const beginEdit = () => {
    const existingStart = asDate(event?.start?.dateTime);
    const existingEnd = asDate(event?.end?.dateTime);
    if (existingStart) setStartAt(existingStart);
    if (existingStart && existingEnd) {
      const existingDuration = (existingEnd.getTime() - existingStart.getTime()) / 60_000;
      setDuration([...DURATIONS].sort((a, b) => Math.abs(a - existingDuration) - Math.abs(b - existingDuration))[0]);
    }
    const savedReminder = event?.reminders?.overrides?.[0]?.minutes;
    if (Number.isFinite(savedReminder)) setReminder([...REMINDERS].sort((a, b) => Math.abs(a - Number(savedReminder)) - Math.abs(b - Number(savedReminder)))[0]);
    setError(''); setFormVisible(true);
  };
  const updateDateTime = (_: DateTimePickerEvent, date?: Date) => {
    setPicker(null);
    if (date) setStartAt((current) => {
      const next = new Date(current);
      if (picker === 'date') next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
      else next.setHours(date.getHours(), date.getMinutes(), 0, 0);
      return next;
    });
  };
  const save = async () => {
    const validation = validateCalendarEventInput({ title: `${title} reminder`, startAt, durationMinutes: duration, reminderMinutes: reminder });
    if (validation) { setError(validation); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      await saveCalendarEvent(sourceType, sourceId, {
        title: `${title} reminder`, description: `Fitness Challenge ${sourceType} reminder`,
        startAt: startAt.toISOString(), endAt: new Date(startAt.getTime() + duration * 60_000).toISOString(), reminderMinutes: reminder,
      }, !!event);
      setFormVisible(false); await refresh(); setMessage('Calendar reminder saved.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Calendar reminder could not be saved.'); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true); setError('');
    try { await deleteCalendarEvent(sourceType, sourceId); setEvent(null); setMessage('Calendar reminder deleted.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Calendar reminder could not be deleted.'); }
    finally { setBusy(false); }
  };
  const disconnect = async () => {
    setBusy(true); setError('');
    try { await disconnectGoogleCalendar(); setConnected(false); setEvent(null); setMessage('Google Calendar disconnected.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Google Calendar could not disconnect.'); }
    finally { setBusy(false); }
  };
  const dt = (date: Date) => date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const selectedAt = asDate(event?.start?.dateTime);

  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.track }]}>
    <View style={styles.header}><Feather name="calendar" size={17} color={colors.primary} /><Text style={[styles.title, { color: colors.text }]}>Google Calendar</Text></View>
    {connected ? <>
      <Text style={[styles.copy, { color: colors.muted }]}>
        Connected to {connectedEmail || 'Google Calendar'}
      </Text>
      {event && selectedAt && <Text style={[styles.copy, { color: colors.muted }]}>Reminder: {dt(selectedAt)}</Text>}
      {!!event && syncStatus === 'failed' && <Text style={styles.error}>This reminder needs to be synchronized again. Reconnect Google Calendar and retry.</Text>}
      {!!event && syncStatus === 'pending' && <Text style={[styles.copy, { color: colors.muted }]}>Reminder synchronization is pending.</Text>}
      <View style={styles.row}>
        <Pressable disabled={busy} onPress={beginEdit} style={[styles.button, { backgroundColor: colors.primary }]}><Text style={styles.buttonText}>{event ? 'Edit reminder' : 'Add reminder'}</Text></Pressable>
        {event && <Pressable disabled={busy} onPress={() => { void remove(); }} style={[styles.secondary, { borderColor: colors.track }]}><Text style={[styles.secondaryText, { color: colors.text }]}>Delete</Text></Pressable>}
        <Pressable disabled={busy} onPress={() => { void connect(); }} style={styles.disconnect}><Text style={{ color: colors.muted, fontSize: 11 }}>Reconnect</Text></Pressable>
        <Pressable disabled={busy} onPress={() => { void disconnect(); }} style={styles.disconnect}><Text style={{ color: colors.muted, fontSize: 11 }}>Disconnect</Text></Pressable>
      </View>
    </> : <Pressable disabled={busy} onPress={() => { void connect(); }} style={[styles.button, { backgroundColor: colors.primary }]}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Connect Google Calendar</Text>}</Pressable>}
    {!!error && <Text style={styles.error}>{error}</Text>}
    {!!message && <Text style={[styles.copy, { color: colors.primary }]}>{message}</Text>}
    <Modal visible={formVisible} transparent animationType="slide" onRequestClose={() => setFormVisible(false)}>
      <View style={styles.scrim}><View style={[styles.sheet, { backgroundColor: colors.card }]}>
        <Text style={[styles.sheetTitle, { color: colors.text }]}>{event ? 'Edit calendar reminder' : 'Schedule calendar reminder'}</Text>
        <Text style={[styles.copy, { color: colors.muted }]}>{title}</Text>
        <View style={styles.row}>
          <Pressable onPress={() => setPicker('date')} style={[styles.secondary, { borderColor: colors.track }]}><Text style={[styles.secondaryText, { color: colors.text }]}>{startAt.toLocaleDateString()}</Text></Pressable>
          <Pressable onPress={() => setPicker('time')} style={[styles.secondary, { borderColor: colors.track }]}><Text style={[styles.secondaryText, { color: colors.text }]}>{startAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text></Pressable>
        </View>
        {picker && Platform.OS === 'web' && <input type={picker} value={picker === 'date' ? `${startAt.getFullYear()}-${String(startAt.getMonth() + 1).padStart(2, '0')}-${String(startAt.getDate()).padStart(2, '0')}` : `${String(startAt.getHours()).padStart(2, '0')}:${String(startAt.getMinutes()).padStart(2, '0')}`} onChange={(event) => { const value = event.currentTarget.value; const next = new Date(startAt); if (picker === 'date') { const [year, month, day] = value.split('-').map(Number); next.setFullYear(year, month - 1, day); } else { const [hours, minutes] = value.split(':').map(Number); next.setHours(hours, minutes, 0, 0); } setStartAt(next); }} />}
        {!!picker && Platform.OS !== 'web' && <DateTimePicker value={startAt} mode={picker} onChange={updateDateTime} display={Platform.OS === 'ios' ? 'spinner' : 'default'} />}
        <Text style={[styles.label, { color: colors.text }]}>Duration</Text>
        <View style={styles.row}>{DURATIONS.map((minutes) => <Pressable key={minutes} onPress={() => setDuration(minutes)} style={[styles.chip, { backgroundColor: duration === minutes ? colors.primary : colors.background }]}><Text style={{ color: duration === minutes ? '#fff' : colors.text }}>{minutes}m</Text></Pressable>)}</View>
        <Text style={[styles.label, { color: colors.text }]}>Reminder</Text>
        <View style={styles.row}>{REMINDERS.map((minutes) => <Pressable key={minutes} onPress={() => setReminder(minutes)} style={[styles.chip, { backgroundColor: reminder === minutes ? colors.primary : colors.background }]}><Text style={{ color: reminder === minutes ? '#fff' : colors.text }}>{minutes === 0 ? 'At time' : `${minutes}m`}</Text></Pressable>)}</View>
        {!!error && <Text style={styles.error}>{error}</Text>}
        <View style={styles.row}><Pressable onPress={() => setFormVisible(false)} style={[styles.secondary, { borderColor: colors.track }]}><Text style={[styles.secondaryText, { color: colors.text }]}>Cancel</Text></Pressable><Pressable disabled={busy} onPress={() => { void save(); }} style={[styles.button, { backgroundColor: colors.primary }]}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Save reminder</Text>}</Pressable></View>
      </View></View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 12, marginTop: 10, gap: 9 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { fontSize: 13, fontWeight: '800' },
  copy: { fontSize: 12, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 40, justifyContent: 'center', alignItems: 'center', borderRadius: 12, paddingHorizontal: 13 },
  buttonText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  secondary: { minHeight: 38, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 },
  secondaryText: { fontSize: 12, fontWeight: '700' },
  disconnect: { padding: 7 },
  error: { color: '#C43D48', fontSize: 12, lineHeight: 17 },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, gap: 12 },
  sheetTitle: { fontSize: 18, fontWeight: '900' },
  label: { fontSize: 13, fontWeight: '800', marginTop: 4 },
  chip: { minWidth: 48, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 11, alignItems: 'center' },
});
