import { describe, expect, it } from '@jest/globals';

import { getNotificationEmail } from '@/app/api/utils/getNotificationEmail';

describe('getNotificationEmail', () => {
  it('returns the first non-empty string', () => {
    expect(getNotificationEmail('a@x.io', 'b@x.io')).toBe('a@x.io');
  });

  it('skips empty, blank and non-string values (the empty login field)', () => {
    expect(getNotificationEmail('', '  ', undefined, null, 5, 'c@x.io')).toBe(
      'c@x.io',
    );
  });

  it('trims the picked value', () => {
    expect(getNotificationEmail('  d@x.io ')).toBe('d@x.io');
  });

  it('returns an empty string when nothing is usable', () => {
    expect(getNotificationEmail('', undefined)).toBe('');
  });
});
