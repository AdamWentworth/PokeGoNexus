// authService.ts

import { getDeviceId } from '../utils/deviceID';
import { createScopedLogger } from '@/utils/logger';
import {
  buildUrl,
  HttpError,
  parseJsonSafe,
  requestWithPolicy,
  toHttpError,
} from './httpClient';
import {
  getStorageString,
  removeStorageKey,
  removeStorageKeys,
  setStorageString,
  STORAGE_KEYS,
} from '@/utils/storage';
import { authContract } from '@shared-contracts/auth';
import { usersContract } from '@shared-contracts/users';
import type {
  AuthRequestPayload,
  AuthUser,
  LoginResponse,
  OAuthSessionResponse,
  RefreshTokenResponse,
  ResetPasswordRequest,
  ConfirmPasswordResetRequest,
  AccountSecuritySummary,
  OAuthProvider,
} from '@shared-contracts/auth';
import type { SecondaryUserUpdateRequest } from '@shared-contracts/users';

const log = createScopedLogger('authService');
const AUTH_API_URL = import.meta.env.VITE_AUTH_API_URL;
const USERS_API_URL = import.meta.env.VITE_USERS_API_URL;

export interface GoogleRegistration {
  provider: 'google' | 'discord' | 'facebook';
  email: string;
  emailVerified: true;
}

export const startGoogleAuthentication = (
  intent: 'login' | 'register' | 'link' = 'login',
): void => {
  const url = new URL(buildUrl(AUTH_API_URL, authContract.endpoints.googleStart));
  url.searchParams.set('device_id', getDeviceId());
  url.searchParams.set('return_to', window.location.origin);
  url.searchParams.set('intent', intent);
  window.location.assign(url.toString());
};

export const startDiscordAuthentication = (
  intent: 'login' | 'register' | 'link' = 'login',
): void => {
  const url = new URL(buildUrl(AUTH_API_URL, authContract.endpoints.discordStart));
  url.searchParams.set('device_id', getDeviceId());
  url.searchParams.set('return_to', window.location.origin);
  url.searchParams.set('intent', intent);
  window.location.assign(url.toString());
};

export const startFacebookAuthentication = (
  intent: 'login' | 'register' | 'link' = 'login',
): void => {
  const url = new URL(buildUrl(AUTH_API_URL, authContract.endpoints.facebookStart));
  url.searchParams.set('device_id', getDeviceId());
  url.searchParams.set('return_to', window.location.origin);
  url.searchParams.set('intent', intent);

  // A redirect that begins inside an installed Android PWA can remain trapped in
  // the standalone window when Facebook is the eventual cross-origin target.
  // Resolve the signed authorization URL first so the browser sees Facebook as
  // the direct navigation destination and hands it off to a regular browser tab.
  if (window.matchMedia?.('(display-mode: standalone)').matches) {
    url.searchParams.set('response_mode', 'json');
    void resolveFacebookAuthorizationUrl(url)
      .then((authorizationUrl) => window.location.assign(authorizationUrl))
      .catch(() => {
        url.searchParams.delete('response_mode');
        window.location.assign(url.toString());
      });
    return;
  }

  window.location.assign(url.toString());
};

export const resolveFacebookAuthorizationUrl = async (url: URL): Promise<string> => {
  const response = await fetch(url.toString(), { credentials: 'include' });
  if (!response.ok) {
    throw new Error('Unable to start Facebook authentication.');
  }
  const payload = await response.json() as { authorizationUrl?: unknown };
  if (typeof payload.authorizationUrl !== 'string') {
    throw new Error('Facebook authorization URL was not provided.');
  }
  return payload.authorizationUrl;
};

export const getPendingGoogleRegistration = async (): Promise<GoogleRegistration> =>
  requestJson<GoogleRegistration>(
    AUTH_API_URL,
    authContract.endpoints.googlePending,
    'GET',
  );

export const completeGoogleRegistration = async (
  userData: AuthRequestPayload,
): Promise<LoginResponse> =>
  requestJson<LoginResponse>(
    AUTH_API_URL,
    authContract.endpoints.googleCompleteRegistration,
    'POST',
    userData,
  );

export const getPendingDiscordRegistration = async (): Promise<GoogleRegistration> =>
  requestJson<GoogleRegistration>(
    AUTH_API_URL,
    authContract.endpoints.discordPending,
    'GET',
  );

export const completeDiscordRegistration = async (
  userData: AuthRequestPayload,
): Promise<LoginResponse> =>
  requestJson<LoginResponse>(
    AUTH_API_URL,
    authContract.endpoints.discordCompleteRegistration,
    'POST',
    userData,
  );

export const getPendingFacebookRegistration = async (): Promise<GoogleRegistration> =>
  requestJson<GoogleRegistration>(
    AUTH_API_URL,
    authContract.endpoints.facebookPending,
    'GET',
  );

export const completeFacebookRegistration = async (
  userData: AuthRequestPayload,
): Promise<LoginResponse> =>
  requestJson<LoginResponse>(
    AUTH_API_URL,
    authContract.endpoints.facebookCompleteRegistration,
    'POST',
    userData,
  );

type RequestPayload = AuthRequestPayload | ConfirmPasswordResetRequest | null;

const JSON_HEADERS = {
  'Content-Type': 'application/json',
};

async function requestJson<T>(
  baseUrl: string,
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  payload: RequestPayload = null,
): Promise<T> {
  const response = await requestWithPolicy(buildUrl(baseUrl, path), {
    method,
    headers: JSON_HEADERS,
    body: payload ? JSON.stringify(payload) : undefined,
  });

  const data = await parseJsonSafe<T | AuthRequestPayload>(response);

  if (!response.ok) {
    throw toHttpError(response.status, data);
  }

  return (data ?? {}) as T;
}

// ==========================
// registerUser
// ==========================
export const registerUser = async (
  userData: AuthRequestPayload,
): Promise<AuthUser> => {
  try {
    const deviceId = getDeviceId();
    return await requestJson<AuthUser>(
      AUTH_API_URL,
      authContract.endpoints.register,
      'POST',
      { ...userData, device_id: deviceId },
    );
  } catch (error: unknown) {
    log.error('Error registering user:', error);
    throw error;
  }
};

// ==========================
// loginUser
// ==========================
export const loginUser = async (
  loginData: AuthRequestPayload,
): Promise<LoginResponse> => {
  try {
    const deviceId = getDeviceId();
    return await requestJson<LoginResponse>(
      AUTH_API_URL,
      authContract.endpoints.login,
      'POST',
      { ...loginData, device_id: deviceId },
    );
  } catch (error: unknown) {
    log.error('Error logging in user:', error);
    throw error;
  }
};

// ==========================
// logoutUser
// ==========================
export const logoutUser = async (): Promise<void> => {
  try {
    await requestJson<unknown>(AUTH_API_URL, authContract.endpoints.logout, 'POST', {});
    removeStorageKeys([
      STORAGE_KEYS.user,
      STORAGE_KEYS.location,
      STORAGE_KEYS.pokemonOwnership,
    ]);
    return Promise.resolve();
  } catch (error: unknown) {
    log.error('Error during logout:', error);
    throw error;
  }
};

// ==========================
// updateUserDetails
// ==========================
export const updateUserDetails = async (
  userId: string,
  userData: AuthRequestPayload
): Promise<{ success: boolean; data?: unknown; error?: string }> => {
  try {
    const data = await requestJson<unknown>(
      AUTH_API_URL,
      authContract.endpoints.updateUser(userId),
      'PUT',
      userData,
    );
    return { success: true, data };
  } catch (error: unknown) {
    log.error('Error updating user:', error);
    if (error instanceof HttpError) {
      return { success: false, error: error.response.data.message };
    }
    return { success: false, error: 'Unknown error' };
  }
};

// ==========================
// updateUserInSecondaryDB
// ==========================
export const updateUserInSecondaryDB = async (
  userId: string,
  userDetails: SecondaryUserUpdateRequest
): Promise<{ success: boolean; data?: unknown; error?: string }> => {
  try {
    const data = await requestJson<{ success: boolean }>(
      USERS_API_URL,
      usersContract.endpoints.updateUser(userId),
      'PUT',
      {
        username: userDetails.username,
        latitude: userDetails.latitude,
        longitude: userDetails.longitude,
        pokemonGoName: userDetails.pokemonGoName,
      },
    );

    return { success: data.success === true, data };
  } catch (error: unknown) {
    log.error('Error updating user in secondary DB:', error);
    if (error instanceof HttpError) {
      return {
        success: false,
        error:
          error.response.data.message ||
          'Failed to update user in secondary DB',
      };
    }
    return { success: false, error: 'Unknown error' };
  }
};

// Remember only the account ID so a later sign-in can finish interrupted setup.
export const ensureRegistrationProfile = async (
  user: AuthUser,
  { newRegistration = false } = {},
): Promise<boolean> => {
  const key = STORAGE_KEYS.pendingProfileUserId;
  if (newRegistration) {
    setStorageString(key, user.user_id);
  } else if (getStorageString(key) !== user.user_id) {
    return true;
  }

  const coords = user.coordinates;
  const result = await updateUserInSecondaryDB(user.user_id, {
    username: user.username,
    ...(user.pokemonGoName && { pokemonGoName: user.pokemonGoName }),
    ...(coords && Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude) && {
      latitude: coords.latitude,
      longitude: coords.longitude,
    }),
  });
  if (result.success && getStorageString(key) === user.user_id) {
    removeStorageKey(key);
  }
  return result.success;
};

// ==========================
// deleteAccount
// ==========================
export const deleteAccount = async (
  userId: string,
  currentPassword?: string,
): Promise<AuthRequestPayload> => {
  try {
    return await requestJson<AuthRequestPayload>(
      AUTH_API_URL,
      authContract.endpoints.deleteUser(userId),
      'DELETE',
      currentPassword ? { currentPassword } : {},
    );
  } catch (error: unknown) {
    log.error('Error deleting account:', error);
    throw error;
  }
};

export const deleteUserData = async (userId: string): Promise<void> => {
  await requestJson(
    USERS_API_URL,
    `/${encodeURIComponent(userId)}`,
    'DELETE',
    {},
  );
};

export const fetchAccountSecurity = async (): Promise<AccountSecuritySummary> =>
  requestJson<AccountSecuritySummary>(
    AUTH_API_URL,
    authContract.endpoints.accountSecurity,
    'GET',
  );

export const revokeAllSessions = async (
  currentPassword?: string,
): Promise<void> => {
  await requestJson(
    AUTH_API_URL,
    authContract.endpoints.revokeAllSessions,
    'POST',
    currentPassword ? { currentPassword } : {},
  );
};

export const requestEmailChange = async (
  email: string,
  currentPassword?: string,
): Promise<void> => {
  await requestJson(
    AUTH_API_URL,
    authContract.endpoints.requestEmailChange,
    'POST',
    { email, ...(currentPassword ? { currentPassword } : {}) },
  );
};

export const confirmEmailChange = async (token: string): Promise<void> => {
  await requestJson(
    AUTH_API_URL,
    authContract.endpoints.confirmEmailChange,
    'POST',
    { token },
  );
};

export const unlinkProvider = async (
  provider: OAuthProvider,
  currentPassword?: string,
): Promise<void> => {
  await requestJson(
    AUTH_API_URL,
    authContract.endpoints.unlinkProvider(provider),
    'DELETE',
    currentPassword ? { currentPassword } : {},
  );
};

// ==========================
// refreshTokenService
// ==========================
export const refreshTokenService = async (): Promise<RefreshTokenResponse> => {
  try {
    return await requestJson<RefreshTokenResponse>(
      AUTH_API_URL,
      authContract.endpoints.refresh,
      'POST',
      {},
    );
  } catch (error: unknown) {
    log.error('Error refreshing token:', error);
    throw error;
  }
};

export const loadOAuthSession = async (): Promise<OAuthSessionResponse> =>
  requestJson<OAuthSessionResponse>(
    AUTH_API_URL,
    authContract.endpoints.refresh,
    'POST',
    {},
  );

// ==========================
// resetPassword
// ==========================
export const resetPassword = async ({
  identifier,
}: ResetPasswordRequest): Promise<AuthRequestPayload> => {
  try {
    return await requestJson<AuthRequestPayload>(
      AUTH_API_URL,
      authContract.endpoints.resetPassword,
      'POST',
      {
        identifier,
      },
    );
  } catch (error: unknown) {
    log.error('Error resetting password:', error);
    throw error;
  }
};

export const confirmPasswordReset = async (
  payload: ConfirmPasswordResetRequest,
): Promise<{ message: string }> =>
  requestJson<{ message: string }>(
    AUTH_API_URL,
    authContract.endpoints.confirmPasswordReset,
    'POST',
    payload,
  );
