'use client';

import type { IAttributeValues } from 'oneentry/types';
import type { FormEvent, JSX } from 'react';
import { useCallback, useContext, useState } from 'react';

import { getApi, isError } from '@/app/api/api/api';
import { useAppSelector } from '@/app/store/hooks';
import { OpenDrawerContext } from '@/app/store/providers/OpenDrawerContext';
import { getApiErrorMessage } from '@/app/utils/getApiErrorMessage';
import FormAnimations from '@/components/forms/animations/FormAnimations';

import ErrorMessage from './inputs/ErrorMessage';
import FormInput from './inputs/FormInput';
import FormSubmitButton from './inputs/FormSubmitButton';

/**
 * Password fields for the reset-password step.
 *
 * This is an auth flow (not a CMS form submission), so the two inputs are
 * defined locally rather than fetched via `getFormByMarker` — the confirm field
 * is a client-only duplicate the CMS does not model. `FormInput` derives the
 * input type from the marker (`password_*` → password) and falls back to the
 * title for the placeholder, so no hardcoded placeholder is needed here.
 */
interface ResetPasswordField {
  marker: string;
  type: string;
  localizeInfos: { title: string };
}

const RESET_PASSWORD_FIELDS: ResetPasswordField[] = [
  {
    marker: 'password_reg',
    type: 'password',
    localizeInfos: { title: 'Password' },
  },
  {
    marker: 'password_confirm',
    type: 'password',
    localizeInfos: { title: 'Confirm password' },
  },
];

/**
 * Reset password form component that allows users to set a new password.
 * This component renders a form for users to enter and confirm a new password
 * after successfully verifying their identity through the OTP process.
 * It handles form submission and communicates with the authentication API
 * to update the user's password.
 * @param   {object}           props      - Component properties
 * @param   {IAttributeValues} props.dict - Dictionary with localized values from server API
 * @returns {JSX.Element}                 Reset password form component with validation and submission handling
 */
const ResetPasswordForm = ({
  dict,
}: {
  dict: IAttributeValues;
}): JSX.Element => {
  /** Get form fields from Redux state (email, OTP code, passwords) */
  const { email_reg, password_reg, password_confirm, otp_code } =
    useAppSelector((state) => state.formFieldsReducer.fields);
  /** Modal context for controlling form modal state */
  const { setComponent, setAction } = useContext(OpenDrawerContext);
  /** State for managing loading status during form submission */
  const [isLoading, setLoading] = useState(false);
  /** State for storing error messages */
  const [error, setError] = useState('');

  /** Extract localized text values from the dictionary */
  const { reset_password_text, new_password_desc, change_password_text } = dict;

  /**
   * Change password with API AuthProvider.
   * Submits the new password to the authentication API after validating all required fields.
   * On success, redirects the user to the sign-in form.
   * @param   {FormEvent<HTMLFormElement>} e - Form submission event
   * @returns {Promise<void>}                Promise that resolves when the form submission is complete
   */
  const onResetSubmit = useCallback(
    async (e: FormEvent<HTMLFormElement>): Promise<void> => {
      /** Prevent default form submission behavior */
      e.preventDefault();

      /** Add null checks for form fields to ensure all required data is present */
      if (!email_reg || !otp_code || !password_reg || !password_confirm) {
        setError('Form fields are not properly initialized');
        return;
      }

      try {
        /** Set loading state to indicate form submission in progress */
        setLoading(true);

        /**
         * Call API to change user's password.
         * SDK ≥ 1.0.191 order: marker, login, event, code, password, repeat[, type].
         * `type` moved to the end and is ignored by the API, so it is not passed —
         * the old position would send `1` as the one-time code.
         */
        const result = await getApi().AuthProvider.changePassword(
          'email',
          email_reg.value as string,
          'reg',
          otp_code.value.toString(),
          password_reg.value as string,
          password_confirm.value as string,
        );

        /** The SDK returns errors as IError instead of throwing */
        if (isError(result)) {
          setError(getApiErrorMessage(result));
        }
        /** If result is successful, open SignIn form for user to log in with new password */
        else if (result) {
          setError('');
          setComponent('SignInForm');
          setAction('');
        } else {
          setError('Invalid or expired code. Please try again.');
        }
        /** Reset loading state after form submission */
        setLoading(false);
      } catch (e) {
        /** Set error message from exception */
        setError(getApiErrorMessage(e));
        /** Reset loading state after form submission */
        setLoading(false);
      }
    },
    [
      email_reg,
      otp_code,
      password_reg,
      password_confirm,
      setComponent,
      setAction,
    ],
  );

  return (
    /** Form animation wrapper with loading state */
    <FormAnimations isLoading={isLoading}>
      {/** Reset password form with onSubmit handler */}
      <form
        name="resetPasswordForm"
        className="mx-auto flex min-h-full w-full max-w-107.5 flex-col gap-4 text-xl leading-5"
        onSubmit={onResetSubmit}
      >
        {/** Form header with title and description */}
        <div className="relative box-border flex shrink-0 flex-col gap-2.5">
          <h2 className="max-w-full text-xl font-bold text-neutral-600">
            {reset_password_text?.value as string}
          </h2>
          <p className="max-w-full text-xs text-gray-400">
            {new_password_desc?.value as string}
          </p>
        </div>

        {/** Form input fields container */}
        <div className="relative mb-8 box-border flex shrink-0 flex-col gap-4">
          {/** Map through reset password form fields to render input components */}
          {RESET_PASSWORD_FIELDS.map((field, index) => {
            return (
              <FormInput
                key={field.marker}
                index={index}
                marker={field.marker}
                type={field.type}
                value=""
                localizeInfos={field.localizeInfos}
              />
            );
          })}
        </div>

        {/** Submit button for password reset form */}
        <FormSubmitButton
          title={change_password_text?.value as string}
          isLoading={isLoading}
          index={10}
        />
        {/** Display error message if present */}
        {error && <ErrorMessage error={error} />}
      </form>
    </FormAnimations>
  );
};

export default ResetPasswordForm;
