
import { supabase } from './supabaseClient';

export interface AuthIdentity {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
}

export interface AuthResponse {
  success: boolean;
  message: string;
  identity?: AuthIdentity;
}

// GET USER PROFILE
const getUserIdentity = async (
  userId: string
): Promise<AuthIdentity> => {
  const { data, error } = await supabase
    .from('users')
    .select('id, full_name, display_name, email, role, status')
    .eq('id', userId)
    .single();

  if (error || !data) {
    throw new Error(
      'Your account profile could not be loaded. Please try again.'
    );
  }

  if (data.status !== 'Active') {
    throw new Error(
      'Your account is currently suspended. Please contact support.'
    );
  }

  return {
    id: data.id,
    name: data.full_name || data.display_name || 'User',
    email: data.email || '',
    isAdmin: data.role === 'admin',
  };
};

// REGISTER
export const registerWithEmail = async (
  name: string,
  email: string,
  password: string
): Promise<AuthResponse> => {
  try {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        data: {
          full_name: name.trim(),
        },
      },
    });

    if (error) {
      return {
        success: false,
        message: error.message,
      };
    }

    if (!data.user) {
      return {
        success: false,
        message: 'Account creation failed. Please try again.',
      };
    }

    // Email confirmation is enabled in Supabase.
    // The user must confirm their email before logging in.
    if (!data.session) {
      return {
        success: true,
        message:
          'Account created! Please check your email and confirm your account before logging in.',
      };
    }

    try {
      const identity = await getUserIdentity(data.user.id);

      return {
        success: true,
        message: 'Account created successfully!',
        identity,
      };
    } catch (profileError) {
      await supabase.auth.signOut();
      throw profileError;
    }
  } catch (error) {
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : 'Registration failed. Please try again.',
    };
  }
};

// LOGIN
export const loginWithEmail = async (
  email: string,
  password: string
): Promise<AuthResponse> => {
  try {
    const { data, error } =
      await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

    if (error) {
      return {
        success: false,
        message: error.message,
      };
    }

    if (!data.user) {
      return {
        success: false,
        message: 'Login failed. Please try again.',
      };
    }

    try {
      const identity = await getUserIdentity(data.user.id);

      return {
        success: true,
        message: 'Welcome back!',
        identity,
      };
    } catch (profileError) {
      // Prevent keeping an authenticated session if the profile
      // is missing or the account is not active.
      await supabase.auth.signOut();
      throw profileError;
    }
  } catch (error) {
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : 'Login failed. Please try again.',
    };
  }
};

// LOGOUT
export const logoutUser = async (): Promise<AuthResponse> => {
  try {
    const { error } = await supabase.auth.signOut();

    if (error) {
      return {
        success: false,
        message: error.message,
      };
    }

    return {
      success: true,
      message: 'Logged out successfully.',
    };
  } catch (error) {
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : 'Logout failed. Please try again.',
    };
  }
};

// RESTORE CURRENT SESSION
export const getCurrentIdentity =
  async (): Promise<AuthIdentity | null> => {
    const { data, error } = await supabase.auth.getSession();

    if (error || !data.session?.user) {
      return null;
    }

    try {
      return await getUserIdentity(data.session.user.id);
    } catch (profileError) {
      console.error('Could not restore user profile:', profileError);

      await supabase.auth.signOut();

      return null;
    }
  };
