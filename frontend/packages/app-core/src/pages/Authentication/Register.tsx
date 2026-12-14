// src/components/Register.tsx

import { useEffect, useState, FC } from 'react';
import { Link, useSearchParams } from 'react-router';
import RegisterForm from './FormComponents/RegisterForm';
import SuccessMessage from './SuccessMessage';
import useRegisterForm from './hooks/useRegisterForm';
import {
  completeGoogleRegistration,
  completeDiscordRegistration,
  completeFacebookRegistration,
  ensureRegistrationProfile,
  getPendingGoogleRegistration,
  getPendingDiscordRegistration,
  getPendingFacebookRegistration,
  registerUser,
  startGoogleAuthentication,
  startDiscordAuthentication,
  startFacebookAuthentication,
} from '../../services/authService';
import './Register.css';
import { useAuth } from '../../contexts/AuthContext';
import { feedback as appFeedback } from '@/components/feedback';
import LoadingSpinner from '../../components/LoadingSpinner';
import { isApiError } from '../../utils/errors';
import { createScopedLogger } from '@/utils/logger';

// Import centralized types.
import type { RegisterFormValues, User } from '../../types/auth';

const log = createScopedLogger('Register');

const registrationMethods = {
  google: completeGoogleRegistration,
  discord: completeDiscordRegistration,
  facebook: completeFacebookRegistration,
};

const hasSession = (user: User): boolean =>
  Boolean(user.user_id && user.username && user.email) &&
  Number.isFinite(Date.parse(user.accessTokenExpiry)) &&
  Number.isFinite(Date.parse(user.refreshTokenExpiry));

const Register: FC = () => {
  const [searchParams] = useSearchParams();
  const oauthStatus = searchParams.get('oauth');
  const isGoogleReturn = oauthStatus === 'google';
  const isDiscordReturn = oauthStatus === 'discord';
  const isFacebookReturn = oauthStatus === 'facebook';
  const oauthProvider = isGoogleReturn
    ? 'google'
    : isDiscordReturn
      ? 'discord'
      : isFacebookReturn
        ? 'facebook'
        : null;
  const [oauthEmail, setOauthEmail] = useState('');
  const [oauthLoading, setOauthLoading] = useState(Boolean(oauthProvider));
  // useRegisterForm provides all the state and handlers for our register form.
  const {
    values, 
    errors, 
    handleSubmit, 
    validateFields,
    handleInputChange,
    handleCheckboxChange,
    handleAllowLocationChange,
    handleCoordinatesSelect,
    handleLocationInputFocus,
    handleLocationInputBlur,
    selectSuggestion,
    handleLocationUpdate,
    handleOverlayLocationSelect,
    isMapVisible,
    setIsMapVisible,
    selectedCoordinates,
    showLocationWarning,
    suggestions,
    showOptionsOverlay,
    setShowOptionsOverlay,
    locationOptions,
    setErrors
  } = useRegisterForm(onSubmit, { oauthEmail: oauthEmail || undefined });

  const [pendingUser, setPendingUser] = useState<User | null>(null);
  const [isRegistered, setIsRegistered] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const { login } = useAuth();

  useEffect(() => {
    if (oauthStatus === 'account-not-found') {
      appFeedback.info('No account exists for that provider email yet. Choose a sign-up method to register.');
    }
  }, [oauthStatus]);

  useEffect(() => {
    if (!oauthProvider) return;
    const getPending = oauthProvider === 'google'
      ? getPendingGoogleRegistration
      : oauthProvider === 'discord'
        ? getPendingDiscordRegistration
        : getPendingFacebookRegistration;
    getPending()
      .then((pending) => setOauthEmail(pending.email))
      .catch(() => appFeedback.error(
        `${oauthProvider === 'google' ? 'Google' : oauthProvider === 'discord' ? 'Discord' : 'Facebook'} registration expired. Please try again.`,
      ))
      .finally(() => setOauthLoading(false));
  }, [oauthProvider]);

  const finishRegistration = async (user: User) => {
    setIsLoading(true);
    setPendingUser(user);
    try {
      if (!hasSession(user)) return;
      const profileSaved = await ensureRegistrationProfile(user, { newRegistration: true });
      if (!profileSaved) return;
      login(user);
      setPendingUser(null);
      setIsRegistered(true);
    } finally {
      setIsLoading(false);
    }
  };

  // The onSubmit callback invoked when the registration form is submitted.
  async function onSubmit(formValues: RegisterFormValues): Promise<void> {
    log.debug('Form values submitted.', { username: formValues.username });
    
    // Sanitize form values.
    const sanitizedFormValues: RegisterFormValues = {
      ...formValues,
      username: formValues.username.trim(),
      trainerCode: formValues.trainerCode.replace(/\s+/g, ''),
    };

    setIsLoading(true);
    let response: User;
    try {
      const register = oauthEmail && oauthProvider
        ? registrationMethods[oauthProvider]
        : registerUser;
      response = await register(sanitizedFormValues);
    } catch (error: unknown) {
      log.error('Registration error:', error);
    
      if (isApiError(error)) {
        const message = error.response.data.message;
    
        setErrors({
          username: message.includes('Username') ? 'This username is already taken.' : '',
          email: message.includes('Email') ? 'This email is already in use.' : '',
          pokemonGoName: message.includes('Pokémon Go name') ? 'This Pokémon Go name is already taken.' : '',
          trainerCode: message.includes('Trainer Code') ? 'This Trainer Code is already in use.' : ''
        });
    
        appFeedback.error('Registration failed: ' + message);
      } else {
        appFeedback.error('Registration failed: Please check your input and try again.');
      }
    
      setIsLoading(false);
      return;
    }

    const coords = response.coordinates;
    await finishRegistration({
      user_id: response.user_id,
      email: response.email,
      username: response.username,
      pokemonGoName: response.pokemonGoName ?? '',
      trainerCode: response.trainerCode ?? '',
      allowLocation: response.allowLocation ?? false,
      location: response.location ?? '',
      coordinates: coords && Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)
        ? coords
        : null,
      accessTokenExpiry: response.accessTokenExpiry,
      refreshTokenExpiry: response.refreshTokenExpiry,
    });
  }

  if (!isLoading && pendingUser) {
    const canRetry = hasSession(pendingUser);
    return (
      <main className="register-page">
        <section className="register-form register-form--method" role="alert">
          <h1>Account created</h1>
          <p>{canRetry
            ? 'We couldn’t finish saving your trainer profile. Try again or sign in later on this browser.'
            : 'Please sign in to finish setting up your account.'}</p>
          <div className="register-actions">
            <Link className="register-login-link" to="/login">Sign in</Link>
            {canRetry && (
              <button className="register-continue" type="button" onClick={() => void finishRegistration(pendingUser)}>
                Retry profile setup
              </button>
            )}
          </div>
        </section>
      </main>
    );
  }

  return (
    <div>
      {isLoading || oauthLoading ? (
        <LoadingSpinner />
      ) : isRegistered ? (
        <SuccessMessage 
          mainMessage="Successfully Registered and Logged in"
          detailMessage="You are now successfully registered and logged in!" 
        />
      ) : (
        <RegisterForm 
          onSubmit={handleSubmit} 
          errors={errors} 
          values={values}
          validateFields={validateFields}
          handleInputChange={handleInputChange}
          handleCheckboxChange={handleCheckboxChange}
          handleAllowLocationChange={handleAllowLocationChange}
          handleCoordinatesSelect={handleCoordinatesSelect}
          handleLocationInputFocus={handleLocationInputFocus}
          handleLocationInputBlur={handleLocationInputBlur}
          selectSuggestion={selectSuggestion}
          handleLocationUpdate={handleLocationUpdate}
          handleOverlayLocationSelect={handleOverlayLocationSelect}
          isMapVisible={isMapVisible}
          setIsMapVisible={setIsMapVisible}
          selectedCoordinates={selectedCoordinates}
          showLocationWarning={showLocationWarning}
          suggestions={suggestions}
          showOptionsOverlay={showOptionsOverlay}
          setShowOptionsOverlay={setShowOptionsOverlay}
          locationOptions={locationOptions}
          oauthProvider={oauthEmail && oauthProvider ? oauthProvider : undefined}
          onGoogleClick={() => startGoogleAuthentication('register')}
          onDiscordClick={() => startDiscordAuthentication('register')}
          onFacebookClick={() => startFacebookAuthentication('register')}
        />
      )}
    </div>
  );
};

export default Register;
