import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import BrandHeader from '../components/BrandHeader';
import type { AuthResult } from '../viewmodels/AuthViewModel';

interface ForgotPasswordScreenProps {
  onSubmit: (email: string) => Promise<AuthResult>;
  onBackToLogin: () => void;
  isSubmitting: boolean;
}

export default function ForgotPasswordScreen({ onSubmit, onBackToLogin, isSubmitting }: ForgotPasswordScreenProps) {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [messageIsError, setMessageIsError] = useState(false);

  const handleSubmit = async (): Promise<void> => {
    if (isSubmitting) return;
    const result = await onSubmit(email);
    setMessage(result.message);
    setMessageIsError(!result.success);
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BrandHeader />
        <Text style={styles.title}>Forgot <Text style={styles.accent}>Password?</Text></Text>
        <Text style={styles.subtitle}>Enter your account email and we’ll send a password reset link.</Text>
        <Text style={styles.label}>Email address</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="Enter your email"
          placeholderTextColor="#9991B0"
          style={styles.input}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="emailAddress"
          accessibilityLabel="Email address"
        />
        {message ? <Text style={[styles.message, { color: messageIsError ? '#D9435F' : '#36834A' }]}>{message}</Text> : null}
        <TouchableOpacity style={styles.primaryButton} onPress={() => void handleSubmit()} disabled={isSubmitting} accessibilityState={{ disabled: isSubmitting, busy: isSubmitting }}>
          <Text style={styles.primaryText}>{isSubmitting ? 'Sending...' : 'Send Reset Link'}</Text>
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
  label: { color: '#302849', fontSize: 12, fontWeight: '700', marginBottom: 8 },
  input: { minHeight: 54, borderWidth: 1, borderColor: '#D9D2F0', borderRadius: 15, paddingHorizontal: 16, color: '#171326', backgroundColor: '#FFFFFF', fontSize: 14 },
  message: { fontSize: 12, lineHeight: 18, marginTop: 14 },
  primaryButton: { backgroundColor: '#CDFF7E', borderRadius: 28, minHeight: 56, justifyContent: 'center', alignItems: 'center', marginTop: 22 },
  primaryText: { color: '#171326', fontSize: 15, fontWeight: '800' },
  backButton: { alignItems: 'center', paddingVertical: 18 },
  backText: { color: '#6F4BF2', fontSize: 13, fontWeight: '800' },
});
