import { describe, expect, it } from '@jest/globals';
import type { IWsNotification } from 'oneentry/types';

import { parseProductNotification } from '@/app/api/utils/parseProductNotification';

describe('parseProductNotification', () => {
  it('extracts id, price and status from a product notification', () => {
    const res: IWsNotification = {
      message: '',
      product: {
        id: 103,
        attributes: { price: { value: '250' } },
        status: { identifier: 'in_stock' },
      },
    };
    expect(parseProductNotification(res)).toEqual({
      id: 103,
      price: 250,
      statusIdentifier: 'in_stock',
    });
  });

  it('returns null when the event is not about a product', () => {
    expect(parseProductNotification(undefined)).toBeNull();
    expect(parseProductNotification({ message: 'hi' })).toBeNull();
    expect(
      parseProductNotification({ message: '', product: 'oops' }),
    ).toBeNull();
    expect(
      parseProductNotification({ message: '', product: { title: 'no id' } }),
    ).toBeNull();
  });

  it('keeps the old behaviour on a product without price or status', () => {
    const update = parseProductNotification({
      message: '',
      product: { id: '7' },
    });
    expect(update?.id).toBe('7');
    expect(update?.price).toBeNaN();
    expect(update?.statusIdentifier).toBeUndefined();
  });
});
