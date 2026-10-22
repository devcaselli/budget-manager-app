import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { BrlCurrencyPipe } from '@shared/pipes/brl-currency.pipe';

import { Wallet } from '../../models/wallet';
import { WALLET_PHASE_LABEL, WALLET_PHASE_PILL_CLASS } from '../../models/wallet-phase';
import { WalletPhasePipe } from '../../pipes/wallet-phase.pipe';

@Component({
  selector: 'app-wallet-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrlCurrencyPipe, WalletPhasePipe],
  templateUrl: './wallet-list.component.html',
  styleUrl: './wallet-list.component.scss',
})
export class WalletListComponent {
  readonly wallets = input.required<readonly Wallet[]>();
  readonly selectedWalletId = input<string | null>(null);
  readonly favoriteWalletId = input<string | null>(null);
  readonly isLoading = input(false);
  readonly walletSelect = output<Wallet>();
  readonly favoriteToggle = output<Wallet>();
  readonly walletReview = output<Wallet>();
  readonly walletAdvance = output<Wallet>();
  readonly walletPromote = output<Wallet>();

  protected readonly phaseLabel = WALLET_PHASE_LABEL;
  protected readonly phasePillClass = WALLET_PHASE_PILL_CLASS;

  protected isSelected(wallet: Wallet): boolean {
    return this.selectedWalletId() === wallet.id;
  }

  protected isFavorite(wallet: Wallet): boolean {
    return this.favoriteWalletId() === wallet.id;
  }

  protected onFavoriteClick(event: Event, wallet: Wallet): void {
    event.stopPropagation();
    this.favoriteToggle.emit(wallet);
  }

  protected onReviewClick(event: Event, wallet: Wallet): void {
    event.stopPropagation();
    this.walletReview.emit(wallet);
  }

  protected onAdvanceClick(event: Event, wallet: Wallet): void {
    event.stopPropagation();
    this.walletAdvance.emit(wallet);
  }

  protected onPromoteClick(event: Event, wallet: Wallet): void {
    event.stopPropagation();
    this.walletPromote.emit(wallet);
  }
}
