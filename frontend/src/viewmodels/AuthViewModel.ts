
import { useEffect, useState } from 'react';

import {
  validateEmail,
  validatePassword,
} from '../models/AuthModel';

import {
  loginWithEmail,
  registerWithEmail,
  logoutUser,
  getCurrentIdentity,
} from '../services/supabase/authService';

import type { AuthIdentity } from '../services/supabase/authService';

export type AuthScreen = 'Onboarding' | 'Login' | 'Register' | 'Home';

export interface AuthResult {
  success: boolean;
  message: string;
  identity?: AuthIdentity;
}

export default function useAuthViewModel() {
  const [authScreen, setAuthScreen] =
    useState<AuthScreen>('Onboarding');

  const [currentUser, setCurrentUser] =
    useState<AuthIdentity | null>(null);

  const [isInitializing, setIsInitializing] = useState(true);

  // Restore the user's Supabase session when the app starts.
  useEffect(() => {
    let isMounted = true;

    const restoreSession = async () => {
      try {
        const identity = await getCurrentIdentity();

        if (!isMounted) return;

        if (identity) {
          setCurrentUser(identity);
          setAuthScreen('Home');
        } else {
          setCurrentUser(null);
          setAuthScreen('Onboarding');
        }
      } catch (error) {
        console.error('Session restoration error:', error);

        if (isMounted) {
          setCurrentUser(null);
          setAuthScreen('Onboarding');
        }
      } finally {
        if (isMounted) {
          setIsInitializing(false);
        }
      }
    };

    restoreSession();

    return () => {
      isMounted = false;
    };
  }, []);

  const showLogin = () => setAuthScreen('Login');

  const showRegister = () => setAuthScreen('Register');

  const showOnboarding = () => setAuthScreen('Onboarding');

  // Login using Supabase Auth.
  const login = async (
    email: string,
    password: string
  ): Promise<AuthResult> => {
    if (!email.trim() || !password) {
      return {
        success: false,
        message: 'Please enter your email and password.',
      };
    }

    if (!validateEmail(email)) {
      return {
        success: false,
        message: 'Please enter a valid email address.',
      };
    }

    try {
      const result = await loginWithEmail(email, password);

      if (!result.success || !result.identity) {
        return {
          success: false,
          message: result.message,
        };
      }

      setCurrentUser(result.identity);
      setAuthScreen('Home');

      return {
        success: true,
        message: result.message || 'Welcome back!',
        identity: result.identity,
      };
    } catch (error) {
      console.error('Login error:', error);

      return {
        success: false,
        message: 'Something went wrong. Please try again.',
      };
    }
  };

  // Register a new account using Supabase Auth.
  const register = async (
    name: string,
    email: string,
    password: string,
    confirmPassword: string
  ): Promise<AuthResult> => {
    if (
      !name.trim() ||
      !email.trim() ||
      !password ||
      !confirmPassword
    ) {
      return {
        success: false,
        message: 'Please fill in all fields.',
      };
    }

    if (!validateEmail(email)) {
      return {
        success: false,
        message: 'Please enter a valid email address.',
      };
    }

    if (!validatePassword(password)) {
      return {
        success: false,
        message: 'Password must be at least 6 characters.',
      };
    }

    if (password !== confirmPassword) {
      return {
        success: false,
        message: 'Passwords do not match.',
      };
    }

    try {
      const result = await registerWithEmail(
        name,
        email,
        password
      );

      if (!result.success) {
        return {
          success: false,
          message: result.message,
        };
      }

      // With email confirmation enabled, Supabase may create the
      // account without creating an active login session.
      // In that case, keep the user on Register until confirmation.
      if (result.identity) {
        setCurrentUser(result.identity);
        setAuthScreen('Home');
      }

      return {
        success: true,
        message: result.message,
        identity: result.identity,
      };
    } catch (error) {
      console.error('Registration error:', error);

      return {
        success: false,
        message: 'Something went wrong. Please try again.',
      };
    }
  };

  const forgotPassword = (): string => {
    return 'Password recovery is not configured yet.';
  };

  // Sign out from Supabase.
  const logout = async (): Promise<void> => {
    try {
      await logoutUser();
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      setCurrentUser(null);
      setAuthScreen('Login');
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
    forgotPassword,
    logout,
    currentUser,
    isInitializing,
  };
}
