import React, { useState } from 'react';
import { ActivityIndicator, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import type { Colors } from '../theme/Color';

export interface CalendarEditorValues {
  title: string;
  description: string;
  date: string;
  startTime: string;
  durationMinutes: number;
}

interface Props {
  visible: boolean;
  colors: Colors;
  initial: CalendarEditorValues;
  saving?: boolean;
  status?: string;
  maxDurationMinutes?: number;
  onClose: () => void;
  onSave: (values: CalendarEditorValues) => void;
  onDelete?: () => void;
}

const parseDateTime = (date: string, time: string): Date => {
  const value = new Date(`${date}T${time || '09:00'}:00`);
  return Number.isNaN(value.getTime()) ? new Date() : value;
};
const dateKey = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
const timeKey = (value: Date) => `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;

export default function CalendarEventEditor({ visible, colors, initial, saving = false, status, maxDurationMinutes, onClose, onSave, onDelete }: Props) {
  const [values, setValues] = useState(initial);
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);
  const update = (field: keyof CalendarEditorValues, value: string | number) => setValues((current) => ({ ...current, [field]: value }));
  const onPickerChange = (_event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS !== 'ios') setPicker(null);
    if (!selected || !picker) return;
    update(picker === 'date' ? 'date' : 'startTime', picker === 'date' ? dateKey(selected) : timeKey(selected));
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.track }]}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={[styles.heading, { color: colors.text }]}>{onDelete ? 'Edit calendar event' : 'Add to Google Calendar'}</Text>
            <Text style={[styles.hint, { color: colors.muted }]}>Event times use your device time zone.</Text>
            <Text style={[styles.label, { color: colors.muted }]}>Title</Text>
            <TextInput value={values.title} onChangeText={(value) => update('title', value)} maxLength={200} style={[styles.input, { color: colors.text, backgroundColor: colors.background, borderColor: colors.track }]} />
            <Text style={[styles.label, { color: colors.muted }]}>Details</Text>
            <TextInput value={values.description} onChangeText={(value) => update('description', value)} multiline maxLength={4000} style={[styles.input, styles.multiline, { color: colors.text, backgroundColor: colors.background, borderColor: colors.track }]} />
            <Text style={[styles.label, { color: colors.muted }]}>Date (YYYY-MM-DD)</Text>
            <View style={styles.row}>
              <TextInput value={values.date} onChangeText={(value) => update('date', value)} style={[styles.input, styles.flex, { color: colors.text, backgroundColor: colors.background, borderColor: colors.track }]} />
              <TouchableOpacity style={[styles.pickerButton, { borderColor: colors.primary }]} onPress={() => setPicker('date')}><Text style={{ color: colors.primary }}>Pick</Text></TouchableOpacity>
            </View>
            <Text style={[styles.label, { color: colors.muted }]}>Time (HH:MM)</Text>
            <View style={styles.row}>
              <TextInput value={values.startTime} onChangeText={(value) => update('startTime', value)} style={[styles.input, styles.flex, { color: colors.text, backgroundColor: colors.background, borderColor: colors.track }]} />
              <TouchableOpacity style={[styles.pickerButton, { borderColor: colors.primary }]} onPress={() => setPicker('time')}><Text style={{ color: colors.primary }}>Pick</Text></TouchableOpacity>
            </View>
            <Text style={[styles.label, { color: colors.muted }]}>Duration in minutes{maxDurationMinutes ? ` (max ${Math.floor(maxDurationMinutes / 60)} hours)` : ''}</Text>
            <TextInput value={String(values.durationMinutes)} onChangeText={(value) => update('durationMinutes', Number(value))} keyboardType="number-pad" style={[styles.input, { color: colors.text, backgroundColor: colors.background, borderColor: colors.track }]} />
            {picker && <DateTimePicker value={parseDateTime(values.date, values.startTime)} mode={picker} display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={onPickerChange} />}
            {status ? <Text accessibilityRole="alert" style={[styles.status, { color: status.toLowerCase().includes('fail') ? '#D9435F' : colors.primary }]}>{status}</Text> : null}
            <View style={styles.actions}>
              <TouchableOpacity onPress={onClose} disabled={saving} style={[styles.action, { borderColor: colors.track }]}><Text style={{ color: colors.text }}>Cancel</Text></TouchableOpacity>
              {onDelete ? <TouchableOpacity onPress={onDelete} disabled={saving} style={[styles.action, { borderColor: '#D9435F' }]}><Text style={{ color: '#D9435F' }}>Delete</Text></TouchableOpacity> : null}
              <TouchableOpacity onPress={() => onSave(values)} disabled={saving} style={[styles.action, { backgroundColor: colors.primary, borderColor: colors.primary }]}>{saving ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '700' }}>Save</Text>}</TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 18, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { maxHeight: '92%', borderRadius: 20, borderWidth: 1, padding: 20 },
  heading: { fontSize: 19, fontWeight: '800' },
  hint: { fontSize: 12, marginTop: 5, marginBottom: 12 },
  label: { fontSize: 12, fontWeight: '700', marginTop: 10, marginBottom: 5 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 11, paddingVertical: 10, minHeight: 42 },
  multiline: { minHeight: 70, textAlignVertical: 'top' },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pickerButton: { borderWidth: 1, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 10 },
  status: { marginTop: 12, fontSize: 12, fontWeight: '700' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 18 },
  action: { minHeight: 42, borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
});
