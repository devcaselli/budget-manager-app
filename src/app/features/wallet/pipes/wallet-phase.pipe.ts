import { Pipe, PipeTransform } from '@angular/core';

import { Wallet } from '../models/wallet';
import { WalletPhase, walletPhaseOf } from '../models/wallet-phase';

/** Pure: memoized per wallet reference, so it is safe inside `@for` rows. */
@Pipe({ name: 'walletPhase' })
export class WalletPhasePipe implements PipeTransform {
  transform(wallet: Pick<Wallet, 'state' | 'closed'>): WalletPhase {
    return walletPhaseOf(wallet);
  }
}
