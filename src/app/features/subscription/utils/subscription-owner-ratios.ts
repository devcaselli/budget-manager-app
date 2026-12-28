import { Share } from '@features/share/models/share';

/**
 * Owner ratio by subscription id, for the shares in effect in `month` (`YYYY-MM`), by the
 * backend's `Share.isEffectiveFor` rule. A subscription not in the map is fully the owner's.
 */
export function subscriptionOwnerRatios(
  shares: readonly Share[],
  month: string,
): ReadonlyMap<string, number> {
  return new Map(
    shares
      .filter(
        (share) =>
          share.sourceType === 'SUBSCRIPTION' &&
          share.status === 'ACTIVE' &&
          (!share.stoppedFromMonth || share.stoppedFromMonth > month),
      )
      .map((share) => [share.sourceId, share.ownerRatio]),
  );
}
