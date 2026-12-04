import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import BrandHeader from '../components/BrandHeader';
import GenderPicker from '../components/GenderPicker';
import type { AccountDetails, RequiredDetail } from '../models/ProfileModel';
import type { AuthResult } from '../viewmodels/AuthViewModel';

interface CompleteProfileScreenProps {
  missing: RequiredDetail[];
  initialDetails: AccountDetails;
  initialMessage: string;
  onSubmit: (details: AccountDetails) => Promise<AuthResult>;
  onSignOut: () => Promise<AuthResult>;
  isSubmitting: boolean;
}

// Shown after a login when required details are missing. It asks only for
// the missing ones.
export default function CompleteProfileScreen({
  missing,
  initialDetails,
  initialMessage,
  onSubmit,
  onSignOut,
  isSubmitting,
}: CompleteProfileScreenProps) {
  const [details, setDetails] = useState(initialDetails);
  const [message, setMessage] = useState(initialMessage);

  const update = (changes: Partial<AccountDetails>): void =>
    setDetails((current) => ({ ...current, ...changes }));

  const run = async (action: Promise<AuthResult>): Promise<void> => {
    const result = await action;

    if (!result.success) {
      setMessage(result.message);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar barStyle="dark-content" />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <BrandHeader />

        <View style={styles.intro}>
          <Text style={styles.title}>
            Complete Your <Text style={styles.purple}>Profile</Text>
          </Text>
          <Text style={styles.subtitle}>
            We only need the details below. You can change them later in
            Profile.
          </Text>
        </View>

        {missing.includes('fullName') ? (
          <>
            <Text style={styles.label}>Full name</Text>
            <TextInput
              value={details.fullName}
              onChangeText={(fullName) => update({ fullName })}
              placeholder="Enter your full name"
              placeholderTextColor="#9991B0"
              style={styles.input}
              autoCapitalize="words"
              textContentType="name"
            />
          </>
        ) : null}

        {missing.includes('username') ? (
          <>
            <Text style={styles.label}>Username</Text>
            <TextInput
              value={details.username}
              onChangeText={(username) => update({ username })}
              placeholder="Choose a username"
              placeholderTextColor="#9991B0"
              style={styles.input}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={21}
            />
          </>
        ) : null}

        {missing.includes('age') ? (
          <>
            <Text style={styles.label}>Age</Text>
            <TextInput
              value={details.age}
              onChangeText={(age) => update({ age })}
              placeholder="Enter your age"
              placeholderTextColor="#9991B0"
              style={styles.input}
              keyboardType="number-pad"
              maxLength={3}
            />
          </>
        ) : null}

        {missing.includes('gender') ? (
          <>
            <Text style={styles.label}>Gender</Text>
            <GenderPicker
              value={details.gender}
              onChange={(gender) => update({ gender })}
            />
          </>
        ) : null}

        {message ? <Text style={styles.message}>{message}</Text> : null}

        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.primaryButton}
          onPress={() => void run(onSubmit(details))}
          disabled={isSubmitting}
          accessibilityRole="button"
          accessibilityState={{ disabled: isSubmitting, busy: isSubmitting }}
        >
          <Text style={styles.primaryButtonText}>
            {isSubmitting ? 'Please wait...' : 'Save and Continue'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.signOut}
          onPress={() => void run(onSignOut())}
          disabled={isSubmitting}
          accessibilityRole="button"
        >
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// Same look as Register.
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F6FF',
  },

  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 25,
    paddingTop: 55,
    paddingBottom: 30,
  },

  intro: {
    marginTop: 35,
    marginBottom: 22,
  },

  title: {
    color: '#171326',
    fontSize: 32,
    fontWeight: '900',
  },

  purple: {
    color: '#6F4BF2',
  },

  subtitle: {
    color: '#625B7D',
    fontSize: 13,
    lineHeight: 20,
    marginTop: 7,
  },

  label: {
    color: '#302849',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 7,
    marginTop: 12,
  },

  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: '#D9D2F0',
    borderRadius: 14,
    paddingHorizontal: 14,
    color: '#171326',
    backgroundColor: 'rgba(255,255,255,0.92)',
    fontSize: 13,
  },

  message: {
    color: '#D9435F',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 16,
  },

  primaryButton: {
    backgroundColor: '#CDFF7E',
    borderRadius: 28,
    minHeight: 54,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 22,
  },

  primaryButtonText: {
    color: '#171326',
    fontSize: 15,
    fontWeight: '800',
  },

  signOut: {
    alignSelf: 'center',
    padding: 14,
    marginTop: 10,
  },

  signOutText: {
    color: '#6F4BF2',
    fontSize: 12,
    fontWeight: '800',
  },
});
