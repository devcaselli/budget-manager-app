import { Subscription } from '../models/subscription';

/** Whether the subscription is charged in `month` (`YYYY-MM`): started and not yet ended. */
export function isSubscriptionApplicable(
  subscription: Pick<Subscription, 'startMonth' | 'endMonth'>,
  month: string,
): boolean {
  return (
    subscription.startMonth <= month &&
    (subscription.endMonth === null || month < subscription.endMonth)
  );
}
