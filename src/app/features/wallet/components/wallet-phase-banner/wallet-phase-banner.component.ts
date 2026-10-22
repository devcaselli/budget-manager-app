import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Wallet } from '../../models/wallet';
import { walletPhaseOf } from '../../models/wallet-phase';

type BannerPhase = 'CLOSED' | 'REVIEW' | 'COMPLETED';
type BannerTone = 'warn' | 'neutral';
type ActionStyle = 'solid' | 'ghost';

interface BannerAction {
  readonly label: string;
  readonly style: ActionStyle;
}

interface BannerCopy {
  readonly tone: BannerTone;
  readonly pulse: boolean;
  readonly status: string;
  readonly sub: string;
  readonly action: BannerAction | null;
}

interface BannerView extends BannerCopy {
  readonly title: string;
}

const BANNER_COPY: Readonly<Record<BannerPhase, BannerCopy>> = {
  CLOSED: {
    tone: 'warn',
    pulse: true,
    status: 'is closed',
    sub: 'Nothing can be added, paid or edited. Move it to review to reconcile.',
    action: { label: 'Move to review', style: 'solid' },
  },
  REVIEW: {
    tone: 'warn',
    pulse: false,
    status: 'is in review',
    sub: 'Items and payments can still be adjusted. Budget and schedule are locked.',
    action: { label: 'Complete wallet', style: 'ghost' },
  },
  COMPLETED: {
    tone: 'neutral',
    pulse: false,
    status: 'is completed',
    sub: 'This wallet is permanently read-only.',
    action: null,
  },
};

/**
 * Persistent, non-dismissible banner describing the active wallet's locked phase.
 * Renders nothing for OPEN / PREVIEW. Presentational: the host owns the advance flow.
 */
@Component({
  selector: 'app-wallet-phase-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wallet-phase-banner.component.html',
  styleUrl: './wallet-phase-banner.component.scss',
})
export class WalletPhaseBannerComponent {
  readonly wallet = input.required<Wallet>();
  readonly advance = output<void>();

  protected readonly view = computed<BannerView | null>(() => {
    const wallet = this.wallet();
    const phase = walletPhaseOf(wallet);
    if (phase !== 'CLOSED' && phase !== 'REVIEW' && phase !== 'COMPLETED') return null;

    return { ...BANNER_COPY[phase], title: `${wallet.description || 'Unnamed'} ${BANNER_COPY[phase].status}` };
  });
}
