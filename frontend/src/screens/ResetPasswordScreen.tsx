import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import BrandHeader from '../components/BrandHeader';
import type { AuthResult } from '../viewmodels/AuthViewModel';

interface ResetPasswordScreenProps {
  onSubmit: (password: string, confirmPassword: string) => Promise<AuthResult>;
  onBackToLogin: () => void;
  isSubmitting: boolean;
  errorMessage?: string;
}

export default function ResetPasswordScreen({ onSubmit, onBackToLogin, isSubmitting, errorMessage = '' }: ResetPasswordScreenProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState(errorMessage);
  const [messageIsError, setMessageIsError] = useState(true);

  const displayedMessage = message || errorMessage;
  const displayedMessageIsError = message ? messageIsError : true;

  const handleSubmit = async (): Promise<void> => {
    if (isSubmitting) return;
    const result = await onSubmit(password, confirmPassword);
    setMessage(result.message);
    setMessageIsError(!result.success);
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BrandHeader />
        <Text style={styles.title}>Set a New <Text style={styles.accent}>Password</Text></Text>
        <Text style={styles.subtitle}>Choose a new password for your MOVEWELL account.</Text>
        <Text style={styles.label}>New password</Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="At least 6 characters"
          placeholderTextColor="#9991B0"
          style={styles.input}
          secureTextEntry
          autoCapitalize="none"
          textContentType="newPassword"
          accessibilityLabel="New password"
        />
        <Text style={styles.label}>Confirm new password</Text>
        <TextInput
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="Re-enter your new password"
          placeholderTextColor="#9991B0"
          style={styles.input}
          secureTextEntry
          autoCapitalize="none"
          textContentType="newPassword"
          accessibilityLabel="Confirm new password"
        />
        {displayedMessage ? <Text style={[styles.message, { color: displayedMessageIsError ? '#D9435F' : '#36834A' }]}>{displayedMessage}</Text> : null}
        <TouchableOpacity style={styles.primaryButton} onPress={() => void handleSubmit()} disabled={isSubmitting} accessibilityState={{ disabled: isSubmitting, busy: isSubmitting }}>
          <Text style={styles.primaryText}>{isSubmitting ? 'Updating...' : 'Update Password'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.backButton} onPress={onBackToLogin}>
          <Text style={styles.backText}>Back to Log In</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F6FF' },
  content: { flexGrow: 1, paddingHorizontal: 25, paddingTop: 65, paddingBottom: 30 },
  title: { color: '#171326', fontSize: 34, fontWeight: '900', marginTop: 55 },
  accent: { color: '#6F4BF2' },
  subtitle: { color: '#625B7D', fontSize: 14, lineHeight: 21, marginTop: 10, marginBottom: 22 },
  label: { color: '#302849', fontSize: 12, fontWeight: '700', marginBottom: 8, marginTop: 14 },
  input: { minHeight: 54, borderWidth: 1, borderColor: '#D9D2F0', borderRadius: 15, paddingHorizontal: 16, color: '#171326', backgroundColor: '#FFFFFF', fontSize: 14 },
  message: { fontSize: 12, lineHeight: 18, marginTop: 14 },
  primaryButton: { backgroundColor: '#CDFF7E', borderRadius: 28, minHeight: 56, justifyContent: 'center', alignItems: 'center', marginTop: 22 },
  primaryText: { color: '#171326', fontSize: 15, fontWeight: '800' },
  backButton: { alignItems: 'center', paddingVertical: 18 },
  backText: { color: '#6F4BF2', fontSize: 13, fontWeight: '800' },
});
