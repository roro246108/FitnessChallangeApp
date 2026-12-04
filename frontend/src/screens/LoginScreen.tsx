
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  ActivityIndicator,
} from 'react-native';

import BrandHeader from '../components/BrandHeader';
import type { AuthResult } from '../viewmodels/AuthViewModel';

interface LoginScreenProps {
  onLogin: (email: string, password: string) => Promise<AuthResult>;
  onRegister: () => void;
  onForgotPassword: () => void;
  onGoogleSignIn: () => Promise<AuthResult>;
  isSubmitting: boolean;
  initialMessage?: string;
  initialMessageIsError?: boolean;
}

export default function LoginScreen({
  onLogin,
  onRegister,
  onForgotPassword,
  onGoogleSignIn,
  isSubmitting,
  initialMessage = '',
  initialMessageIsError = true,
}: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [messageIsError, setMessageIsError] = useState(true);
  const [isLoading, setIsLoading] = useState(false);

const displayedMessage = message || initialMessage;

const displayedMessageIsError = message
  ? messageIsError
  : initialMessageIsError;

const handleLogin = async () => {
  if (isLoading) return;

  setMessage('');

  try {
    setIsLoading(true);

    const result = await onLogin(email, password);

    setMessage(result.message);
    setMessageIsError(!result.success);
  } catch (error) {
    console.error('Login screen error:', error);

    setMessage('Something went wrong. Please try again.');
    setMessageIsError(true);
  } finally {
    setIsLoading(false);
  }
};
  

  const handleForgotPassword = () => {
    setMessage('');
    onForgotPassword();
  };

  const handleGoogleSignIn = async (): Promise<void> => {
    if (isSubmitting) return;
    const result = await onGoogleSignIn();
    if (result.success) return;
    setMessage(result.message);
    setMessageIsError(true);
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
            Welcome{' '}
            <Text style={styles.purple}>Back</Text>
          </Text>

          <Text style={styles.subtitle}>
            Your next level starts here.
          </Text>
        </View>

        <View style={styles.form}>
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
            editable={!isLoading}
          />

          <Text style={styles.label}>Password</Text>

          <View style={styles.passwordContainer}>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Enter your password"
              placeholderTextColor="#9991B0"
              style={styles.passwordInput}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="password"
              editable={!isLoading}
            />

            <TouchableOpacity
              onPress={() =>
                setShowPassword((current) => !current)
              }
              disabled={isLoading}
              accessibilityLabel={
                showPassword ? 'Hide password' : 'Show password'
              }
            >
              <Text style={styles.showPassword}>
                {showPassword ? 'Hide' : 'Show'}
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.forgotButton}
            onPress={handleForgotPassword}
            disabled={isLoading}
          >
            <Text style={styles.forgotText}>
              Forgot password?
            </Text>
          </TouchableOpacity>

          {displayedMessage ? (
            <Text
              style={[
                styles.message,
                { color: displayedMessageIsError ? '#D9435F' : '#36834A' },
              ]}
            >
              {displayedMessage}
            </Text>
          ) : null}

          <TouchableOpacity
            activeOpacity={0.85}
            style={[
              styles.primaryButton,
              isLoading && styles.disabledButton,
            ]}
            onPress={handleLogin}
            disabled={isSubmitting}
            accessibilityState={{ disabled: isSubmitting, busy: isSubmitting }}
          >
            <Text style={styles.primaryButtonText}>
              {isSubmitting ? 'Signing in...' : 'Log In'}
            </Text>
            <Text style={styles.arrow}>→</Text>
          </TouchableOpacity>

          <View style={styles.dividerRow}>
            <View style={styles.divider} />

            <Text style={styles.dividerText}>
              or continue with
            </Text>

            <View style={styles.divider} />
          </View>

          <TouchableOpacity
            style={styles.googleButton}
            onPress={() => void handleGoogleSignIn()}
            disabled={isSubmitting}
            accessibilityState={{ disabled: isSubmitting, busy: isSubmitting }}
          >
            <Text style={styles.googleG}>G</Text>
            <Text style={styles.googleText}>{isSubmitting ? 'Connecting...' : 'Continue with Google'}</Text>
          </TouchableOpacity>

          <View style={styles.footer}>
            <Text style={styles.footerText}>
              Don&apos;t have an account?{' '}
            </Text>

            <TouchableOpacity
              onPress={onRegister}
              disabled={isLoading}
            >
              <Text style={styles.footerLink}>
                Sign Up
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F6FF',
  },

  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 25,
    paddingTop: 65,
    paddingBottom: 30,
  },

  intro: {
    marginTop: 55,
    marginBottom: 30,
  },

  title: {
    color: '#171326',
    fontSize: 39,
    fontWeight: '900',
  },

  purple: {
    color: '#6F4BF2',
  },

  subtitle: {
    color: '#625B7D',
    fontSize: 15,
    marginTop: 8,
  },

  form: {
    width: '100%',
  },

  label: {
    color: '#302849',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
    marginTop: 15,
  },

  input: {
    minHeight: 54,
    borderWidth: 1,
    borderColor: '#D9D2F0',
    borderRadius: 15,
    paddingHorizontal: 16,
    color: '#171326',
    backgroundColor: 'rgba(255,255,255,0.9)',
    fontSize: 14,
  },

  passwordContainer: {
    minHeight: 54,
    borderWidth: 1,
    borderColor: '#D9D2F0',
    borderRadius: 15,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.9)',
  },

  passwordInput: {
    flex: 1,
    color: '#171326',
    fontSize: 14,
    paddingVertical: 14,
  },

  showPassword: {
    color: '#6F4BF2',
    fontSize: 12,
    fontWeight: '700',
    paddingLeft: 8,
  },

  forgotButton: {
    alignSelf: 'flex-end',
    paddingVertical: 15,
  },

  forgotText: {
    color: '#6F4BF2',
    fontWeight: '700',
    fontSize: 12,
  },

  message: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },

  primaryButton: {
    backgroundColor: '#CDFF7E',
    borderRadius: 28,
    minHeight: 56,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 14,
    marginTop: 8,
  },

  disabledButton: {
    opacity: 0.7,
  },

  primaryButtonText: {
    color: '#171326',
    fontSize: 16,
    fontWeight: '800',
  },

  arrow: {
    color: '#171326',
    fontSize: 22,
  },

  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 25,
  },

  divider: {
    height: 1,
    backgroundColor: '#D9D2F0',
    flex: 1,
  },

  dividerText: {
    color: '#625B7D',
    fontSize: 12,
  },

  googleButton: {
    minHeight: 53,
    borderWidth: 1,
    borderColor: '#D9D2F0',
    borderRadius: 27,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
  },

  googleG: {
    fontSize: 21,
    fontWeight: '900',
    color: '#4285F4',
  },

  googleText: {
    color: '#171326',
    fontSize: 13,
    fontWeight: '700',
  },

  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 28,
  },

  footerText: {
    color: '#625B7D',
    fontSize: 12,
  },

  footerLink: {
    color: '#6F4BF2',
    fontSize: 12,
    fontWeight: '800',
  },

  demoBox: {
    backgroundColor: '#ECE6FF',
    padding: 12,
    borderRadius: 12,
    marginTop: 24,
  },

  demoTitle: {
    color: '#6F4BF2',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 5,
  },

  demoText: {
    color: '#625B7D',
    fontSize: 11,
    marginTop: 3,
  },
});
