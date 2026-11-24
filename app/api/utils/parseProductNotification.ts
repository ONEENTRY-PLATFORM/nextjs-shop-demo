import type { IWsNotification } from 'oneentry/types';

/**
 * Product update carried by a WebSocket `notification` event.
 * @property {number | string} id                 - Product id.
 * @property {number}          price              - New price (NaN when the event has none).
 * @property {string}          [statusIdentifier] - New status marker.
 */
export interface IProductNotificationUpdate {
  id: number | string;
  price: number;
  statusIdentifier?: string | undefined;
}

/**
 * Narrow an `unknown` value to a plain object.
 * @param   {unknown} value - Value to check.
 * @returns {boolean}       Whether the value is a non-null object.
 */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * Extract a product price/status update from a WebSocket notification.
 * Since SDK 1.0.180 the payload fields beyond `message` are typed `unknown`,
 * so the shape is checked here instead of being trusted.
 * @param   {IWsNotification}                 res - Notification payload.
 * @returns {IProductNotificationUpdate|null}     Update, or null when the event is not about a product.
 */
export const parseProductNotification = (
  res: IWsNotification | undefined,
): IProductNotificationUpdate | null => {
  const product = res?.product;
  if (!isRecord(product)) {
    return null;
  }
  const id = product.id;
  if (typeof id !== 'number' && typeof id !== 'string') {
    return null;
  }

  const attributes = isRecord(product.attributes) ? product.attributes : {};
  const price = isRecord(attributes.price) ? attributes.price.value : undefined;
  const status = isRecord(product.status)
    ? product.status.identifier
    : undefined;

  return {
    id,
    price: parseInt(String(price), 10),
    statusIdentifier: typeof status === 'string' ? status : undefined,
  };
};
