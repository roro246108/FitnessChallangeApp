import { useCallback, useEffect, useRef, useState } from 'react';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import type { AuthIdentity } from '../models/AuthModel';
import { validateEmail, validatePassword } from '../models/AuthModel';
import {
  cleanProfile,
  genderOptions,
  getMissingDetails,
  readSignUpDetails,
  validateProfile,
  type AccountDetails,
  type RequiredDetail,
} from '../models/ProfileModel';
import {
  authRepository,
  type PublicUserProfile,
} from '../repositories/authRepository';
import { DUPLICATE_VALUE, toCommunityError } from '../repositories/communityErrors';
import { profileRepository } from '../repositories/profileRepository';

WebBrowser.maybeCompleteAuthSession();

export type AuthScreen = 'Onboarding' | 'Login' | 'Register' | 'ForgotPassword' | 'ResetPassword' | 'CompleteProfile' | 'Home';

export interface AuthResult {
  success: boolean;
  message: string;
  identity?: AuthIdentity;
}

export interface RegistrationForm extends AccountDetails {
  email: string;
  password: string;
  confirmPassword: string;
}

export interface PendingDetails {
  missing: RequiredDetail[];
  details: AccountDetails;
  message: string;
}

const USERNAME_TAKEN = 'This username is already taken. Please choose another one.';

function pickDetails(
  details: AccountDetails,
  fields: RequiredDetail[],
): Partial<AccountDetails> {
  return Object.fromEntries(fields.map((field) => [field, details[field]]));
}

// Saves what the member typed in Register into their users row, and returns
// what is still missing. A problem here never blocks the login: the member is
// asked for the missing details instead.
async function saveSignUpDetails(
  profile: PublicUserProfile,
): Promise<PendingDetails> {
  const saved: AccountDetails = {
    fullName: profile.full_name ?? '',
    username: profile.username ?? '',
    age: profile.age === null ? '' : String(profile.age),
    gender: genderOptions.find((option) => option === profile.gender) ?? '',
  };
  let missing = getMissingDetails(saved);
  let message = '';

  if (missing.length === 0) {
    return { missing, details: saved, message };
  }

  const { data } = await authRepository.getSession();
  const typed = readSignUpDetails(data.session?.user.user_metadata ?? {});
  const details = { ...saved, ...pickDetails(typed, missing) };
  const errors = validateProfile(details);
  const ready = missing.filter((field) => !errors[field]);

  // The username is saved separately, because someone else may have taken it.
  const steps: RequiredDetail[][] = [
    ready.filter((field) => field !== 'username'),
    ready.filter((field) => field === 'username'),
  ];

  for (const fields of steps) {
    if (fields.length === 0) continue;

    try {
      await profileRepository.saveAccountDetails(pickDetails(details, fields));
      missing = missing.filter((field) => !fields.includes(field));
    } catch (error) {
      const { code, message: text } = toCommunityError(error);
      message = code === DUPLICATE_VALUE ? USERNAME_TAKEN : text;
    }
  }

  return { missing, details, message };
}

interface AuthErrorDetails {
  name?: string;
  code?: string;
  status?: number;
  message: string;
}

function authErrorDetails(error: unknown): AuthErrorDetails {
  if (!error || typeof error !== 'object') {
    return { message: typeof error === 'string' ? error : 'Unknown authentication error' };
  }

  const candidate = error as Record<string, unknown>;
  const rawMessage = typeof candidate.message === 'string'
    ? candidate.message
    : 'Unknown authentication error';
  const message = rawMessage
    .replace(/\bBearer\s+[^\s"']+/gi, 'Bearer [REDACTED]')
    .replace(/\b(access_token|refresh_token|password|token)\s*[:=]\s*[^\s,;"']+/gi, '$1=[REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED_TOKEN]');

  return {
    name: typeof candidate.name === 'string' ? candidate.name : undefined,
    code: typeof candidate.code === 'string' ? candidate.code : undefined,
    status: typeof candidate.status === 'number' ? candidate.status : undefined,
    message,
  };
}

function logAuthError(context: string, error: unknown): void {
  if (__DEV__) {
    console.error(`[Auth] ${context}`, authErrorDetails(error));
  }
}

const EMAIL_REGISTERED_MESSAGE =
  'This email is already registered. Log in, continue with Google, or reset your password.';

// Supabase's own error codes for a refused registration.
const REGISTRATION_MESSAGES: Record<string, string> = {
  over_email_send_rate_limit:
    'Too many confirmation emails were sent. Your account was not created. Please try again in about an hour.',
  over_request_rate_limit:
    'Too many attempts. Please wait a few minutes and try again.',
  email_address_not_authorized:
    'Confirmation emails cannot be sent to this address yet. Your account was not created.',
  email_address_invalid: 'This email address is not accepted. Please use another one.',
  signup_disabled: 'New registrations are turned off at the moment.',
  email_provider_disabled: 'Registration with email is turned off at the moment.',
};

function registrationErrorMessage(error: unknown): string {
  const details = authErrorDetails(error);
  const code = details.code?.toLowerCase() ?? '';
  const message = details.message.toLowerCase();
  if (REGISTRATION_MESSAGES[code]) {
    return REGISTRATION_MESSAGES[code];
  }
  if (code === 'user_already_exists' || code === 'email_exists'
    || message.includes('already registered') || message.includes('already been registered')) {
    return EMAIL_REGISTERED_MESSAGE;
  }
  if (code === 'redirect_to_not_allowed' || code === 'redirect_url_not_allowed'
    || (message.includes('redirect') && (message.includes('allow') || message.includes('not permitted')))) {
    return 'Email confirmation could not be configured. Please contact support.';
  }
  if (code === 'weak_password' || (message.includes('password') && (message.includes('least') || message.includes('weak')))) {
    return 'Password does not meet the account requirements.';
  }
  if (code === 'invalid_credentials' || message.includes('invalid login credentials')) {
    return 'Email or password is incorrect.';
  }
  if (message.includes('invalid email') || message.includes('email address is invalid')) {
    return 'Please enter a valid email address.';
  }
  if (message.includes('database error saving new user') || message.includes('error creating user')) {
    return 'Account setup could not be completed. Please try again later or contact support.';
  }
  if (message.includes('network') || message.includes('fetch')) {
    return 'Unable to connect. Check your internet connection and try again.';
  }
  if (message.includes('email not confirmed')) {
    return 'Please confirm your email before logging in.';
  }
  if (details.status && details.status >= 500) {
    return 'The authentication service could not complete your request. Please try again later.';
  }
  return `We could not create your account. Please try again later.${
    code ? ` (Reason: ${code})` : ''
  }`;
}

function authErrorMessage(error: unknown): string {
  const message = authErrorDetails(error).message.toLowerCase();
  if (message.includes('invalid login credentials')) {
    return 'Email or password is incorrect.';
  }
  if (message.includes('already registered') || message.includes('already been registered')) {
    return 'This email is already registered. Please log in.';
  }
  if (message.includes('password') && message.includes('least')) {
    return 'Password does not meet the account requirements.';
  }
  if (message.includes('network') || message.includes('fetch')) {
    return 'Unable to connect. Check your internet connection and try again.';
  }
  if (message.includes('email not confirmed')) {
    return 'Please confirm your email before logging in.';
  }
  return 'Authentication failed. Please try again.';
}

function passwordUpdateErrorMessage(error: unknown): string {
  const details = authErrorDetails(error);
  const code = details.code?.toLowerCase() ?? '';
  const message = details.message.toLowerCase();
  if (code === 'weak_password' || message.includes('password') && message.includes('weak')) {
    return 'Password does not meet the account requirements.';
  }
  if (code.includes('expired') || code.includes('invalid')
    || message.includes('expired') || message.includes('invalid')) {
    return 'This password reset link is invalid or expired. Request a new one.';
  }
  if (message.includes('network') || message.includes('fetch')) {
    return 'Unable to connect. Check your internet connection and try again.';
  }
  return 'Could not update your password. Please try again.';
}

function passwordResetRequestErrorMessage(error: unknown): string {
  const details = authErrorDetails(error);
  const message = details.message.toLowerCase();
  if (message.includes('network') || message.includes('fetch')) {
    return 'Unable to connect. Check your internet connection and try again.';
  }
  if (details.code?.toLowerCase().includes('redirect') || message.includes('redirect')) {
    return 'Password reset redirect is not configured. Please contact support.';
  }
  return 'Unable to send a password reset email right now. Please try again.';
}

function googleSignInErrorMessage(error: unknown): string {
  const details = authErrorDetails(error);
  const message = details.message.toLowerCase();
  if (message.includes('network') || message.includes('fetch')) {
    return 'Unable to connect to Google. Check your internet connection and try again.';
  }
  if (message.includes('cancel')) return 'Google sign-in was cancelled.';
  return 'Google sign-in could not be completed. Please try again.';
}

export default function useAuthViewModel() {
  const [authScreen, setAuthScreen] = useState<AuthScreen>('Onboarding');
  const [currentUser, setCurrentUser] = useState<AuthIdentity | null>(null);
  const [isRestoring, setIsRestoring] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authNotice, setAuthNotice] = useState('');
  const [authNoticeIsError, setAuthNoticeIsError] = useState(true);
  const [pendingDetails, setPendingDetails] = useState<PendingDetails | null>(null);
  const hydrationRef = useRef<{
    userId: string;
    promise: Promise<AuthIdentity>;
  } | null>(null);
  const hydratedUserIdRef = useRef<string | null>(null);
  const currentUserRef = useRef<AuthIdentity | null>(null);
  const authCodeExchangesRef = useRef<Map<string, Promise<void>>>(new Map());
  const passwordRecoveryActiveRef = useRef(false);
  // A ref changes immediately, so a fast double tap cannot register twice.
  const registeringRef = useRef(false);
  const authCallbackHandlerRef = useRef<(url: string) => Promise<void>>(async () => undefined);

  const showLogin = (): void => {
    setAuthNotice('');
    setAuthNoticeIsError(true);
    setAuthScreen('Login');
  };
  const showRegister = (): void => {
    setAuthNotice('');
    setAuthNoticeIsError(true);
    setAuthScreen('Register');
  };
  const showOnboarding = (): void => setAuthScreen('Onboarding');

  const hydrateUser = useCallback(async (
    userId: string,
    authEmail: string,
    metadataName?: string,
  ): Promise<AuthIdentity> => {
    if (hydratedUserIdRef.current === userId && currentUserRef.current) {
      return currentUserRef.current;
    }
    if (hydrationRef.current?.userId === userId) {
      return hydrationRef.current.promise;
    }

    const pending = (async () => {
      const profile = await authRepository.getProfile(userId);
      if (passwordRecoveryActiveRef.current) {
        throw new Error('Password recovery is active.');
      }
      if (hydrationRef.current?.userId !== userId) {
        throw new Error('Authentication changed while loading the account.');
      }
      if (!profile || profile.id !== userId) {
        throw new Error('Your account profile is not available yet.');
      }
      if (profile.status && profile.status.toLowerCase() !== 'active') {
        throw new Error('This account is not active. Contact support for help.');
      }

      const pendingProfile = await saveSignUpDetails(profile);
      if (passwordRecoveryActiveRef.current) {
        throw new Error('Password recovery is active.');
      }
      if (hydrationRef.current?.userId !== userId) {
        throw new Error('Authentication changed while loading the account.');
      }

      const email = authEmail.trim();
      const name = profile.full_name?.trim()
        || profile.display_name?.trim()
        || metadataName?.trim()
        || email.split('@')[0]
        || 'Member';
      const identity: AuthIdentity = {
        id: userId,
        name,
        email,
        isAdmin:
          profile.role?.toLowerCase() === 'admin'
          && profile.status?.toLowerCase() === 'active',
      };
      hydratedUserIdRef.current = userId;
      currentUserRef.current = identity;
      setCurrentUser(identity);
      setAuthNotice('');
      setAuthNoticeIsError(true);
      if (pendingProfile.missing.length > 0) {
        setPendingDetails(pendingProfile);
        setAuthScreen('CompleteProfile');
      } else {
        setPendingDetails(null);
        setAuthScreen('Home');
      }
      return identity;
    })();

    const hydration = { userId, promise: pending };
    hydrationRef.current = hydration;
    try {
      return await pending;
    } finally {
      if (hydrationRef.current === hydration) hydrationRef.current = null;
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    const handleAuthCallback = async (url: string): Promise<void> => {
      const parsed = Linking.parse(url);
      const callbackPath = parsed.scheme === 'exp' || parsed.scheme === 'exps'
        ? parsed.path ?? ''
        : [parsed.hostname, parsed.path].filter(Boolean).join('/');
      if (!callbackPath.replace(/^--\/?/, '').replace(/^\/+|\/+$/g, '').endsWith('auth/callback')) return;

      const callbackType = String(parsed.queryParams?.type ?? '');
      if (callbackType === 'recovery') {
        passwordRecoveryActiveRef.current = true;
        setAuthScreen('ResetPassword');
        await authRepository.setPasswordRecoveryPending(true);
      }

      const urlObject = new URL(url);
      const fragmentParams = new URLSearchParams(urlObject.hash.replace(/^#/, ''));
      const errorDescription = String(
        parsed.queryParams?.error_description
          ?? fragmentParams.get('error_description')
          ?? '',
      );
      if (errorDescription) {
        if (!mounted) return;
        setAuthNotice(errorDescription);
        setAuthNoticeIsError(true);
        setAuthScreen(callbackType === 'recovery' ? 'ResetPassword' : 'Login');
        return;
      }

      const code = parsed.queryParams?.code;
      if (typeof code !== 'string' || !code) return;
      const existingExchange = authCodeExchangesRef.current.get(code);
      if (existingExchange) return existingExchange;
      const exchange = (async (): Promise<void> => {
        const { error } = await authRepository.exchangeAuthCode(code);
        if (error) throw error;
      })();
      authCodeExchangesRef.current.set(code, exchange);
      await exchange;
    };
    authCallbackHandlerRef.current = handleAuthCallback;

    const linkingSubscription = Linking.addEventListener('url', ({ url }) => {
      void handleAuthCallback(url).catch(() => {
        if (!mounted) return;
        setAuthNotice(passwordRecoveryActiveRef.current
          ? 'This password reset link is invalid or expired. Request a new one.'
          : 'Could not complete email confirmation. Please request a new confirmation email.');
        setAuthNoticeIsError(true);
        setAuthScreen(passwordRecoveryActiveRef.current ? 'ResetPassword' : 'Login');
      });
    });

    const restoreSession = async (): Promise<void> => {
      try {
        passwordRecoveryActiveRef.current = await authRepository.isPasswordRecoveryPending();
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl) await handleAuthCallback(initialUrl);
        const { data, error } = await authRepository.getSession();
        if (error) throw error;
        if (!mounted) return;
        if (!data.session) {
          if (passwordRecoveryActiveRef.current) {
            passwordRecoveryActiveRef.current = false;
            await authRepository.setPasswordRecoveryPending(false);
          }
          setIsRestoring(false);
          return;
        }
        if (passwordRecoveryActiveRef.current) {
          setAuthScreen('ResetPassword');
          return;
        }
        await hydrateUser(
          data.session.user.id,
          data.session.user.email ?? '',
          String(data.session.user.user_metadata?.full_name ?? ''),
        );
      } catch (error) {
        if (mounted) {
          if (passwordRecoveryActiveRef.current) {
            passwordRecoveryActiveRef.current = false;
            void authRepository.setPasswordRecoveryPending(false);
            setAuthNotice('This password reset link is invalid or expired. Request a new one.');
            setAuthNoticeIsError(true);
            setAuthScreen('ResetPassword');
            return;
          }
          const profileMissing = error instanceof Error
            && error.message.toLowerCase().includes('profile is not available');
          setAuthNotice(profileMissing
            ? 'Your signed-in account has no app profile. Profile provisioning must be configured before continuing.'
            : 'Could not restore your account. Please log in again.');
          setAuthNoticeIsError(true);
          setAuthScreen('Login');
        }
      } finally {
        if (mounted) setIsRestoring(false);
      }
    };

    const { data: { subscription } } = authRepository.onAuthStateChange(
      (event, session) => {
        if (event === 'SIGNED_OUT') {
          passwordRecoveryActiveRef.current = false;
          void authRepository.setPasswordRecoveryPending(false).catch((error: unknown) => {
            logAuthError('Could not clear password recovery state', error);
          });
          hydrationRef.current = null;
          hydratedUserIdRef.current = null;
          currentUserRef.current = null;
          setCurrentUser(null);
          setPendingDetails(null);
          setAuthNotice('');
          setAuthNoticeIsError(true);
          setAuthScreen('Login');
          setIsRestoring(false);
          return;
        }
        if (event === 'PASSWORD_RECOVERY') {
          passwordRecoveryActiveRef.current = true;
          void authRepository.setPasswordRecoveryPending(true).catch((error: unknown) => {
            logAuthError('Could not persist password recovery state', error);
          });
          setAuthNotice('');
          setAuthNoticeIsError(true);
          setAuthScreen('ResetPassword');
          setIsRestoring(false);
          return;
        }
        if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
          // Defer Supabase calls until after its auth callback has completed.
          setTimeout(() => {
            if (!mounted) return;
            if (!session) return;
            if (passwordRecoveryActiveRef.current) return;
            void hydrateUser(
              session.user.id,
              session.user.email ?? '',
              String(session.user.user_metadata?.full_name ?? ''),
            ).catch((error: unknown) => {
              if (!mounted) return;
              if (passwordRecoveryActiveRef.current) return;
              const profileMissing = error instanceof Error
                && error.message.toLowerCase().includes('profile is not available');
              setAuthNotice(profileMissing
                ? 'Your signed-in account has no app profile. Profile provisioning must be configured before continuing.'
                : 'Could not load your account. Please try again.');
              setAuthNoticeIsError(true);
              setAuthScreen('Login');
            });
          }, 0);
        }
      },
    );

    void restoreSession();
    return () => {
      mounted = false;
      authCallbackHandlerRef.current = async () => undefined;
      linkingSubscription.remove();
      subscription.unsubscribe();
    };
  }, [hydrateUser]);

  const login = async (email: string, password: string): Promise<AuthResult> => {
    if (!email.trim() || !password) {
      return { success: false, message: 'Please enter your email and password.' };
    }
    if (!validateEmail(email)) {
      return { success: false, message: 'Please enter a valid email address.' };
    }

    setIsSubmitting(true);
    setAuthNotice('');
    setAuthNoticeIsError(true);
    try {
      const { data, error } = await authRepository.signIn(email, password);
      if (error || !data.user || !data.session) throw error ?? new Error('Missing session');
      const identity = await hydrateUser(
        data.user.id,
        data.user.email ?? email,
        String(data.user.user_metadata?.full_name ?? ''),
      );
      return { success: true, message: 'Welcome back!', identity };
    } catch (error) {
      const message = error instanceof Error
        && error.message.toLowerCase().includes('profile is not available')
        ? 'Your account profile is missing. Contact support before using the app.'
        : error instanceof Error && error.message.includes('not active')
          ? error.message
          : authErrorMessage(error);
      return { success: false, message };
    } finally {
      setIsSubmitting(false);
    }
  };

  const register = async (form: RegistrationForm): Promise<AuthResult> => {
    const { email, password, confirmPassword } = form;
    const details = cleanProfile<AccountDetails>({
      fullName: form.fullName,
      username: form.username,
      age: form.age,
      gender: form.gender,
    });
    if (
      getMissingDetails(details).length > 0
      || !email.trim() || !password || !confirmPassword
    ) {
      return { success: false, message: 'Please fill in all fields.' };
    }
    const [detailError] = Object.values(validateProfile(details));
    if (detailError) {
      return { success: false, message: detailError };
    }
    if (!validateEmail(email)) {
      return { success: false, message: 'Please enter a valid email address.' };
    }
    if (!validatePassword(password)) {
      return { success: false, message: 'Password must be at least 6 characters.' };
    }
    if (password !== confirmPassword) {
      return { success: false, message: 'Passwords do not match.' };
    }

    if (registeringRef.current) {
      return { success: false, message: 'Creating your account...' };
    }

    registeringRef.current = true;
    setIsSubmitting(true);
    setAuthNotice('');
    setAuthNoticeIsError(true);
    let authAccountCreated = false;
    try {
      const { data, error } = await authRepository.signUp(details, email, password);
      if (error || !data.user) throw error ?? new Error('Account was not created');

      // Supabase answers like this, without an error, when the email already
      // has an account. Nothing was saved and no email was sent.
      if (!data.session && data.user.identities?.length === 0) {
        return { success: false, message: EMAIL_REGISTERED_MESSAGE };
      }

      authAccountCreated = true;

      if (!data.session) {
        setAuthNotice('Account created. Check your email to confirm it, then log in.');
        setAuthNoticeIsError(false);
        setAuthScreen('Login');
        return {
          success: true,
          message: 'Account created. Check your email to confirm it, then log in.',
        };
      }

      const identity = await hydrateUser(
        data.user.id,
        data.user.email ?? email,
        details.fullName,
      );
      return { success: true, message: 'Account created successfully!', identity };
    } catch (error) {
      logAuthError('Registration failed', error);
      const profileMissing = error instanceof Error
        && error.message.toLowerCase().includes('profile is not available');
      const message = profileMissing
        ? 'Your Auth account was created, but its app profile is missing. Profile provisioning must be configured before this account can use the app.'
        : registrationErrorMessage(error);
      if (authAccountCreated) {
        setAuthNotice(message);
        setAuthNoticeIsError(true);
        setAuthScreen('Login');
      }
      return { success: false, message };
    } finally {
      registeringRef.current = false;
      setIsSubmitting(false);
    }
  };

  // Saves the details asked for after a login. Only the missing ones are sent.
  const completeProfile = async (
    values: AccountDetails,
  ): Promise<AuthResult> => {
    if (!pendingDetails) {
      return { success: false, message: 'Please log in again.' };
    }

    const { missing } = pendingDetails;
    const details = cleanProfile(values);
    const errors = validateProfile(details);
    const invalid = missing.find((field) => errors[field]);
    if (invalid) {
      return { success: false, message: errors[invalid] ?? '' };
    }

    setIsSubmitting(true);
    try {
      await profileRepository.saveAccountDetails(pickDetails(details, missing));
      if (missing.includes('fullName') && currentUserRef.current) {
        currentUserRef.current = { ...currentUserRef.current, name: details.fullName };
        setCurrentUser(currentUserRef.current);
      }
      setPendingDetails(null);
      setAuthScreen('Home');
      return { success: true, message: 'Profile completed.' };
    } catch (error) {
      const { code, message } = toCommunityError(error);
      return {
        success: false,
        message: code === DUPLICATE_VALUE ? USERNAME_TAKEN : message,
      };
    } finally {
      setIsSubmitting(false);
    }
  };

  const forgotPassword = (): void => {
    setAuthNotice('');
    setAuthNoticeIsError(true);
    setAuthScreen('ForgotPassword');
  };

  const requestPasswordReset = async (email: string): Promise<AuthResult> => {
    if (!email.trim()) return { success: false, message: 'Please enter your email address.' };
    if (!validateEmail(email)) return { success: false, message: 'Please enter a valid email address.' };

    setIsSubmitting(true);
    try {
      const redirectTo = Linking.createURL('auth/callback');
      const { error } = await authRepository.sendPasswordResetEmail(email, redirectTo);
      if (error) throw error;
      return {
        success: true,
        message: 'If an account exists for that email, a password reset link will arrive shortly. Check your inbox.',
      };
    } catch (error) {
      logAuthError('Password reset request failed', error);
      return { success: false, message: passwordResetRequestErrorMessage(error) };
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetPassword = async (
    password: string,
    confirmPassword: string,
  ): Promise<AuthResult> => {
    if (!password) return { success: false, message: 'Please enter a new password.' };
    if (!validatePassword(password)) {
      return { success: false, message: 'Password must be at least 6 characters.' };
    }
    if (password !== confirmPassword) {
      return { success: false, message: 'Passwords do not match.' };
    }
    if (!passwordRecoveryActiveRef.current) {
      return { success: false, message: 'This password reset link is invalid or expired. Request a new one.' };
    }

    setIsSubmitting(true);
    try {
      const { error } = await authRepository.updatePassword(password);
      if (error) throw error;
      const { error: signOutError } = await authRepository.signOut();
      if (signOutError) throw signOutError;
      await authRepository.setPasswordRecoveryPending(false);
      passwordRecoveryActiveRef.current = false;
      setAuthNotice('Password updated. Log in with your new password.');
      setAuthNoticeIsError(false);
      setAuthScreen('Login');
      return { success: true, message: 'Password updated. Log in with your new password.' };
    } catch (error) {
      logAuthError('Password update failed', error);
      return { success: false, message: passwordUpdateErrorMessage(error) };
    } finally {
      setIsSubmitting(false);
    }
  };

  const signInWithGoogle = async (): Promise<AuthResult> => {
    setIsSubmitting(true);
    try {
      const redirectTo = Linking.createURL('auth/callback');
      console.log('[Google OAuth] Redirect URL:', redirectTo);
      const { data, error } = await authRepository.startGoogleOAuth(redirectTo);
      if (error) throw error;
      if (!data.url) throw new Error('Google authentication did not return a provider URL.');

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== 'success') {
        return { success: false, message: 'Google sign-in was cancelled.' };
      }

      await authCallbackHandlerRef.current(result.url);
      const { data: sessionData, error: sessionError } = await authRepository.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session) throw new Error('Google sign-in did not create a session.');
      const user = sessionData.session.user;
      const identity = await hydrateUser(
        user.id,
        user.email ?? '',
        String(user.user_metadata?.full_name ?? user.user_metadata?.name ?? ''),
      );
      return { success: true, message: 'Signed in with Google.', identity };
    } catch (error) {
      logAuthError('Google sign-in failed', error);
      if (error instanceof Error && error.message.toLowerCase().includes('profile is not available')) {
        return {
          success: false,
          message: 'Google authentication succeeded, but your app profile is not available yet. Contact support.',
        };
      }
      return { success: false, message: googleSignInErrorMessage(error) };
    } finally {
      setIsSubmitting(false);
    }
  };

  const logout = async (): Promise<AuthResult> => {
    setIsSubmitting(true);
    try {
      const { error } = await authRepository.signOut();
      if (error) throw error;
      hydrationRef.current = null;
      hydratedUserIdRef.current = null;
      currentUserRef.current = null;
      setCurrentUser(null);
      setAuthNotice('');
      setAuthNoticeIsError(true);
      setAuthScreen('Login');
      return { success: true, message: 'You have been signed out.' };
    } catch (error) {
      return { success: false, message: authErrorMessage(error) };
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    authScreen,
    setAuthScreen,
    showLogin,
    showRegister,
    showOnboarding,
    login,
    register,
    pendingDetails,
    completeProfile,
    forgotPassword,
    requestPasswordReset,
    resetPassword,
    signInWithGoogle,
    logout,
    currentUser,
    isRestoring,
    isSubmitting,
    authNotice,
    authNoticeIsError,
  };
}
