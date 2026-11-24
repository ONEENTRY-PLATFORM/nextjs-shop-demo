/** Marker of the notification e-mail field in the user form (`isNotificationEmail`). */
export const NOTIFICATION_EMAIL_MARKER = 'email_notifications';

/** Marker of the login field in the user form (`isLogin`). */
export const LOGIN_EMAIL_MARKER = 'email_reg';

/**
 * Pick the e-mail for `notificationData.email` of `Users.updateUser`.
 *
 * The platform refuses the whole update with `400 "notificationData.email" is
 * not allowed to be empty`. The login field (`email_reg`) is not stored in the
 * user's `formData`, so reading only it sent `''` and every profile save and
 * cart/favorites sync failed. The candidates are tried in order: the
 * notification e-mail field, the login field, then the user's identifier
 * (the login e-mail).
 * @param   {unknown[]} candidates - Values in priority order.
 * @returns {string}               First non-empty string, or `''`.
 */
export const getNotificationEmail = (...candidates: unknown[]): string => {
  for (const value of candidates) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return '';
};
