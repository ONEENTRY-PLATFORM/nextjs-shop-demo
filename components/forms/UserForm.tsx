/* eslint-disable jsdoc/no-undefined-types */
'use client';

import type { FormDataType, IFormAttribute } from 'oneentry/types';
import type { FormEvent, JSX, Key } from 'react';
import { useCallback, useContext, useMemo, useState } from 'react';
import { toast } from 'react-toastify';

import { getApi, isError as isApiError } from '@/app/api/api/api';
import { useGetFormByMarkerQuery } from '@/app/api/api/RTKApi';
import {
  getNotificationEmail,
  LOGIN_EMAIL_MARKER,
  NOTIFICATION_EMAIL_MARKER,
} from '@/app/api/utils/getNotificationEmail';
import { useAppSelector } from '@/app/store/hooks';
import { AuthContext } from '@/app/store/providers/AuthContext';
import type { FormProps } from '@/app/types/global';
import { getApiErrorMessage } from '@/app/utils/getApiErrorMessage';
import FormAnimations from '@/components/forms/animations/FormAnimations';

import AuthError from '../pages/AuthError';
import Loader from '../shared/Loader';
import ErrorMessage from './inputs/ErrorMessage';
import FormInput from './inputs/FormInput';
import SubmitButton from './inputs/FormSubmitButton';
import { getFormAttributes } from './utils/getFormAttributes';

/**
 * Input value type.
 * @property {string}  value - Input value.
 * @property {boolean} valid - Input validation status.
 * @property {unknown} [key] - Input key.
 */
export type InputValue = {
  value: string;
  valid: boolean;
  [key: string]: unknown;
};

/**
 * User form component for managing user profile information.
 * Allows authenticated users to update their personal data.
 * @param   {FormProps}        props      - Component props.
 * @param   {string}           props.lang - Current language shortcode.
 * @param   {IAttributeValues} props.dict - dictionary from server getApi().
 * @returns {JSX.Element}                 User form component.
 */
const UserForm = ({ lang, dict }: FormProps): JSX.Element => {
  /** Authentication context providing user authentication status and methods */
  const { isAuth, refreshUser, user } = useContext(AuthContext);

  /** Loading state for form submission */
  const [loading, setLoading] = useState(false);

  /** Error state for form submission errors */
  const [isError, setError] = useState('');

  /**
   * Fetch user registration form data by marker using RTK Query
   * This retrieves form configuration and fields from the OneEntry CMS
   */
  const { data, isLoading, error } = useGetFormByMarkerQuery({
    marker: 'reg',
    lang,
  });

  /**
   * Get form field values from Redux store
   * These values are updated as the user interacts with form inputs
   */
  const fields = useAppSelector((state) => state.formFieldsReducer.fields);

  /**
   * Memoized map of form data for efficient lookup
   * Converts array to object to avoid repeated find() calls in render
   */
  const formDataMap = useMemo(() => {
    if (!user?.formData || !Array.isArray(user.formData)) return {};
    return user.formData.reduce(
      (acc: Record<string, FormDataType>, item: FormDataType) => {
        acc[item.marker as string] = item;
        return acc;
      },
      {} as Record<string, FormDataType>,
    );
  }, [user]);

  /**
   * Handle user data update submission
   * Prepares form data and sends it to the OneEntry API to update user information
   * @param {FormEvent<HTMLFormElement>} e - Form submission event
   */
  const onUpdateUserData = useCallback(
    async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      try {
        setLoading(true);

        /** Prepare form data for submission. Maps through form attributes and creates data objects for each field */
        const attributes = getFormAttributes(data);

        /** Password field resolved by its SDK flag (`isPassword === true`), same fallback as SignInForm. */
        const passwordField =
          attributes.find((field) => field.isPassword === true) ??
          attributes.find((field) => field.marker === 'password_reg');

        /** Empty means "the user did not change the password on this save". */
        const passwordValue = passwordField
          ? String(
              fields[passwordField.marker as keyof typeof fields]?.value ?? '',
            ).trim()
          : '';

        const formData: FormDataType[] = attributes
          .map((field: IFormAttribute): FormDataType | null => {
            /**
             * The password must never travel in `formData`: that payload is
             * ordinary profile data, so a password sent there is stored in the
             * clear alongside the name and phone. It belongs in `authData` and
             * nowhere else. Notification opt-in has its own `notificationData`.
             */
            if (
              field.marker === 'email_notifications' ||
              field.isPassword === true ||
              field.marker === passwordField?.marker
            ) {
              return null;
            }
            const fieldData = fields[field.marker as keyof typeof fields];
            /**
             * The login field is not part of the stored profile, so it comes
             * back empty; sending it as `''` fails the whole update with
             * `400 Login value ('email_reg') must be a non-empty string`.
             * It is sent only when the user actually typed a new login.
             */
            if (
              field.isLogin === true &&
              !String(fieldData?.value ?? '').trim()
            ) {
              return null;
            }
            if (fieldData) {
              return {
                marker: field.marker,
                value: fieldData.value,
                type: 'string',
              };
            }
            return null;
          })
          .filter((el): el is FormDataType => el !== null);

        /** Update user with Users API. Sends the prepared form data to update the user's profile information */
        if (user?.formIdentifier) {
          /** Notification e-mail field resolved by its SDK flag, marker as fallback. */
          const notificationMarker =
            attributes.find((field) => field.isNotificationEmail === true)
              ?.marker ?? NOTIFICATION_EMAIL_MARKER;
          const fieldValue = (marker: string): unknown =>
            fields[marker as keyof typeof fields]?.value;

          const result = await getApi().Users.updateUser({
            formIdentifier: user.formIdentifier,
            formData,
            /**
             * `authData` is OMITTED unless a new password was actually typed.
             * The contract (verified against the live API) is that the key must
             * be absent, not empty: sending it with `''` is a plain "Login or
             * password values are missed" rejection, so an ordinary "save
             * profile" without a password change used to fail its validator.
             */
            ...(passwordValue && passwordField
              ? {
                  authData: [
                    { marker: passwordField.marker, value: passwordValue },
                  ],
                }
              : {}),
            notificationData: {
              email: getNotificationEmail(
                fieldValue(notificationMarker),
                formDataMap[notificationMarker]?.value,
                fieldValue(LOGIN_EMAIL_MARKER),
                user.identifier,
              ),
              phonePush: [],
              phoneSMS: String(fields['phone_reg']?.value || ''),
            },
            /** Merge patch: an empty object keeps the stored cart/favorites. */
            state: {},
          });
          /** `isShell` returns the API error as a value — do not report it as saved. */
          if (isApiError(result)) {
            throw new Error(getApiErrorMessage(result));
          }
        }
        refreshUser();
        setError('');
        setLoading(false);
        toast('Data saved!');
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } catch (e: any) {
        refreshUser();
        setLoading(false);
        setError(e.message);
      }
    },
    [data, fields, formDataMap, user, refreshUser],
  );

  /** Show loader while form data is being fetched */
  if (isLoading) {
    return <Loader />;
  }

  /** Show authentication error if user is not authenticated or data is unavailable */
  if (!isAuth || error || !user?.formData) {
    return <AuthError dict={dict} />;
  }

  return (
    <FormAnimations isLoading={isLoading}>
      <form
        className="flex min-h-full w-full max-w-107.5 flex-col gap-4 text-xl leading-5"
        onSubmit={onUpdateUserData}
      >
        <div className="relative mb-4 box-border flex shrink-0 flex-col gap-4">
          {/** Map through form attributes and render FormInput components Each input is populated with user's current data */}
          {getFormAttributes(data).map((field, index: Key | number) => {
            const marker = field.marker;
            const fieldData =
              (formDataMap as Record<string, FormDataType>)[marker] || {};

            if (field.marker !== 'email_notifications') {
              return (
                <FormInput
                  key={field.marker}
                  index={index as number}
                  {...field}
                  {...fieldData}
                  value={fieldData.value as string}
                />
              );
            }
            return;
          })}
        </div>

        <SubmitButton
          title={dict?.save_button_text?.value as string}
          isLoading={loading}
          index={10}
        />
        {isError && <ErrorMessage error={isError} />}
      </form>
    </FormAnimations>
  );
};

export default UserForm;
