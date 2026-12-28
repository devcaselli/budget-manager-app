import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { BehaviorSubject, debounceTime, of, switchMap, tap } from 'rxjs';
import { formatBrl } from '@shared/utils/currency';
import { CreditCardService } from '@features/credit-card/services/credit-card.service';
import { TagService } from '@features/tag/services/tag.service';
import {
  TagPickerDialogComponent,
  TagPickerDialogData,
  TagPickerDialogResult,
} from '@shared/components/tag-picker-dialog/tag-picker-dialog.component';
import { DESKTOP_DIALOG_MAX_WIDTH, DESKTOP_DIALOG_WIDTH } from '@shared/constants/dialog.constants';
import { matchesNameOrTag } from '@shared/utils/search-filter';
import { TagChip, toTagChips } from '@shared/utils/tag-chips';
import { OmegaViewerLauncher } from '@shared/components/omega-viewer/omega-viewer-launcher';

import {
  SubscriptionFutureConfirmDialogComponent,
  SubscriptionFutureConfirmDialogData,
} from '../../components/subscription-future-confirm-dialog/subscription-future-confirm-dialog.component';
import {
  Subscription,
  SubscriptionFlag,
  SubscriptionState,
} from '../../models/subscription';
import { SubscriptionService } from '../../services/subscription.service';
import { subscriptionOwnerRatios } from '../../utils/subscription-owner-ratios';
import { ownerAmountCents } from '../../utils/owner-amount-cents';
import { todayLocalIsoDate } from '@shared/utils/local-date';
import { isSubscriptionApplicable } from '../../utils/is-subscription-applicable';
import { resolveCurrentAmount } from '../../utils/resolve-current-amount';
import { SplitShareController } from '@features/share/services/split-share.controller';
import { WalletService } from '@features/wallet/services/wallet.service';

interface SubscriptionListItem {
  readonly id: string;
  readonly description: string;
  readonly currency: string;
  readonly creditCardId: string | null;
  readonly creditCardLabel: string | null;
  readonly state: SubscriptionState;
  readonly stateLabel: string;
  readonly flag: SubscriptionFlag;
  readonly isSpecial: boolean;
  readonly amountValue: number;
  readonly canSplit: boolean;
  /** Full price. */
  readonly amount: string;
  /** The owner's part; `null` when not split or when that cannot be known. */
  readonly ownAmount: string | null;
  readonly periodLabel: string;
  readonly startMonthValue: string;
  readonly startMonth: string;
  readonly endMonth: string | null;
  readonly isActive: boolean;
  readonly statusLabel: string;
  readonly versionCount: number;
  readonly hasMultipleVersions: boolean;
  /** "R$70,00 → R$30,00" (first version → currently effective) — only set when multi-version. */
  readonly amountTrend: string | null;
  readonly versions: readonly { effectiveMonth: string; amount: string }[];
  readonly tagIds: readonly string[];
  readonly tagChips: readonly TagChip[];
}

type SubscriptionFilter = 'all' | 'production' | 'preview';

interface SubscriptionTotals {
  /** The owner's part after splits; `—` without a wallet or while the shares are unknown. */
  readonly own: string;
  /** Face value, ignoring splits. */
  readonly full: string;
}

const UNKNOWN_TOTAL = '—';

@Component({
  selector: 'app-subscription-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, ReactiveFormsModule],
  providers: [SplitShareController],
  templateUrl: './subscription-page.html',
  styleUrl: './subscription-page.scss',
})
export class SubscriptionPage {
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly formBuilder = inject(FormBuilder);
  private readonly creditCardService = inject(CreditCardService);
  private readonly subscriptionService = inject(SubscriptionService);
  private readonly walletService = inject(WalletService);
  private readonly tagService = inject(TagService);
  private readonly splitShare = inject(SplitShareController);
  private readonly omegaViewerLauncher = inject(OmegaViewerLauncher);

  /**
   * The wallet currently in context. Its effectiveMonth anchors both how a
   * subscription's amount is resolved for display and the month an edit takes
   * effect. Null when no wallet is selected → falls back to the current month.
   */
  private readonly selectedWallet = toSignal(this.walletService.selectedWallet$, {
    initialValue: null,
  });

  protected readonly creditCards = toSignal(this.creditCardService.cards$, { initialValue: [] });
  private readonly subscriptions = toSignal(this.subscriptionService.subscriptions$, {
    initialValue: [],
  });
  private readonly tags = toSignal(this.tagService.tags$, { initialValue: [] });
  /** Draft tag selection for the create form — only used when creating (not editing). */
  protected readonly newSubscriptionTagIds = signal<readonly string[]>([]);
  protected readonly newSubscriptionTagChips = computed<readonly TagChip[]>(() => {
    const tagNameById = new Map(this.tags().map((tag) => [tag.id, tag.name]));
    return toTagChips(this.newSubscriptionTagIds(), tagNameById);
  });
  private readonly editingSubscriptionId$ = new BehaviorSubject<string | null>(null);
  protected readonly subscriptionFilter = signal<SubscriptionFilter>('all');
  protected readonly activeOnly = signal(true);
  /** Debounced client-side search, no HTTP — Reactive Forms for consistency with Expense's
   * filter pattern (Installment/Subscription previously used a raw `[value]`+`(input)` signal). */
  protected readonly searchControl = new FormControl('', { nonNullable: true });
  protected readonly searchTerm = toSignal(
    this.searchControl.valueChanges.pipe(debounceTime(150)),
    { initialValue: '' },
  );

  protected readonly isLoading = toSignal(this.subscriptionService.loading$, { initialValue: false });
  protected readonly isSaving = toSignal(this.subscriptionService.saving$, { initialValue: false });
  protected readonly updatingSubscriptionId = toSignal(this.subscriptionService.updating$, {
    initialValue: null,
  });
  protected readonly deletingSubscriptionId = toSignal(this.subscriptionService.deleting$, {
    initialValue: null,
  });
  protected readonly errorMessage = toSignal(this.subscriptionService.error$, { initialValue: null });
  protected readonly editingSubscriptionId = toSignal(this.editingSubscriptionId$, {
    initialValue: null,
  });

  protected readonly form = this.formBuilder.nonNullable.group({
    description: ['', [Validators.required, Validators.maxLength(120)]],
    amount: [0, [Validators.required, Validators.min(0.01)]],
    currency: ['BRL', [Validators.required, Validators.minLength(3), Validators.maxLength(3)]],
    creditCardId: [''],
    effectiveMonth: [this.currentMonth(), Validators.required],
    state: ['PRODUCTION' as SubscriptionState, Validators.required],
    specialSubscription: [false],
  });

  protected readonly subscriptionItems = computed<readonly SubscriptionListItem[]>(() =>
    this.subscriptions().map((sub) => this.toListItem(sub)),
  );

  protected readonly filteredSubscriptionItems = computed<readonly SubscriptionListItem[]>(() => {
    const stateFilter = this.subscriptionFilter();
    const activeOnly = this.activeOnly();
    const query = this.searchTerm();

    return this.subscriptionItems().filter((sub) => {
      const stateMatches =
        stateFilter === 'all' ||
        (stateFilter === 'production' && sub.state === 'PRODUCTION') ||
        (stateFilter === 'preview' && sub.state === 'PREVIEW');
      const activeMatches = !activeOnly || sub.isActive;
      const searchMatches = matchesNameOrTag({ name: sub.description, tagChips: sub.tagChips }, query);
      return stateMatches && activeMatches && searchMatches;
    });
  });

  protected readonly filteredCountLabel = computed(() => {
    const visible = this.filteredSubscriptionItems();
    const active = visible.filter((sub) => sub.isActive).length;
    return this.activeOnly() ? `${visible.length} active` : `${visible.length} total · ${active} active`;
  });

  protected readonly activeCount = computed(() =>
    this.subscriptionItems().filter((s) => s.isActive).length,
  );
  /**
   * Owner ratio by subscription id, `null` when it cannot be known. Uses every share of the owner
   * (the wallet endpoint only returns subscriptions charged in that wallet), effective in the
   * wallet's month by the backend's `Share.isEffectiveFor` rule.
   */
  private readonly ownerRatios = computed<ReadonlyMap<string, number> | null>(() => {
    const month = this.selectedWallet()?.effectiveMonth;
    const shares = this.splitShare.shares();
    if (!month || !shares) return null;

    return subscriptionOwnerRatios(shares, month);
  });

  protected readonly sharesUnavailable = this.splitShare.unavailable;

  protected readonly prodTotals = computed(() => this.totalsFor('PRODUCTION'));
  protected readonly previewTotals = computed(() => this.totalsFor('PREVIEW'));

  protected readonly hasEditingSubscription = computed(() => this.editingSubscriptionId() !== null);

  constructor() {
    this.creditCardService.loadAll();
    this.subscriptionService.loadSubscriptions();
    this.tagService.loadAll();
  }

  protected submitSubscription(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const editingId = this.editingSubscriptionId();
    const value = this.form.getRawValue();

    if (editingId) {
      this.subscriptionService
        .update(editingId, {
          description: value.description.trim(),
          newAmount: value.amount,
          creditCardId: value.creditCardId || undefined,
          // Anchor the amount change to the wallet in context (its effectiveMonth),
          // so past/future wallets keep their own historical amount. Omitted when
          // no wallet is selected → backend falls back to the clock month.
          effectiveMonth: this.selectedWallet()?.effectiveMonth,
        })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ next: () => this.resetForm(), error: () => undefined });
      return;
    }

    const request = {
      description: value.description.trim(),
      amount: value.amount,
      currency: value.currency.toUpperCase(),
      ...(value.creditCardId ? { creditCardId: value.creditCardId } : {}),
      effectiveMonth: value.effectiveMonth,
      state: value.state,
      flag: value.specialSubscription ? 'SUBSCRIPTION_DELETE_IGNORE_DATE_VALIDATION' as const : 'NONE' as const,
    };

    if (!value.specialSubscription && this.isFutureMonth(value.effectiveMonth)) {
      const data: SubscriptionFutureConfirmDialogData = {
        description: request.description || 'subscription',
        effectiveMonth: this.formatMonth(value.effectiveMonth),
        state: value.state,
      };

      this.dialog
        .open<SubscriptionFutureConfirmDialogComponent, SubscriptionFutureConfirmDialogData, boolean>(
          SubscriptionFutureConfirmDialogComponent,
          { width: '30rem', maxWidth: 'calc(100vw - 2rem)', data },
        )
        .afterClosed()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((confirmed) => {
          if (confirmed) this.createSubscription(request);
        });
      return;
    }

    this.createSubscription(request);
  }

  protected onSplitClick(item: SubscriptionListItem): void {
    const subscription = this.subscriptions().find((sub) => sub.id === item.id);
    const registeredAmount = subscription && this.registeredAmountOf(subscription);
    if (!registeredAmount) return;

    this.splitShare.open({
      sourceType: 'SUBSCRIPTION',
      id: item.id,
      name: item.description,
      currency: item.currency,
      visibleAmount: item.amountValue,
      registeredAmount,
    });
  }

  /**
   * Price the API checks a new share against: today's month, not the wallet's. `null` when the
   * subscription takes no new share: not started (the API refuses) or already ended (the API
   * accepts, and the payer would be charged every month from then on).
   */
  private registeredAmountOf(subscription: Subscription): number | null {
    const month = todayLocalIsoDate().slice(0, 7);
    const hasPrice =
      isSubscriptionApplicable(subscription, month) &&
      subscription.versions.some((version) => version.effectiveMonth <= month);
    return hasPrice ? resolveCurrentAmount(subscription.versions, month) : null;
  }

  protected editSubscription(sub: SubscriptionListItem): void {
    this.editingSubscriptionId$.next(sub.id);
    this.newSubscriptionTagIds.set([]);
    this.form.reset({
      description: sub.description,
      amount: sub.amountValue,
      currency: sub.currency,
      creditCardId: sub.creditCardId ?? '',
      effectiveMonth: sub.startMonthValue,
      state: sub.state,
      specialSubscription: sub.isSpecial,
    });
    this.form.controls.currency.disable();
    this.form.controls.effectiveMonth.disable();
    this.form.controls.state.disable();
    this.form.controls.specialSubscription.disable();
  }

  protected cancelEdit(): void {
    this.resetForm();
  }

  protected deleteSubscription(id: string): void {
    this.subscriptionService
      .delete(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          if (this.editingSubscriptionId() === id) this.resetForm();
        },
        error: () => undefined,
      });
  }

  protected onNewSubscriptionTagsClick(): void {
    const data: TagPickerDialogData = {
      availableTags: this.tags(),
      selectedTagIds: this.newSubscriptionTagIds(),
    };

    this.dialog
      .open<TagPickerDialogComponent, TagPickerDialogData, TagPickerDialogResult>(
        TagPickerDialogComponent,
        { width: DESKTOP_DIALOG_WIDTH, maxWidth: DESKTOP_DIALOG_MAX_WIDTH, data },
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((selectedTagIds) => {
        if (selectedTagIds !== undefined) this.newSubscriptionTagIds.set(selectedTagIds);
      });
  }

  protected toggleSpecial(): void {
    const current = this.form.controls.specialSubscription.value;
    this.form.controls.specialSubscription.setValue(!current);
  }

  protected setSubscriptionFilter(filter: SubscriptionFilter): void {
    this.subscriptionFilter.set(filter);
  }

  protected toggleActiveOnly(): void {
    this.activeOnly.update((value) => !value);
  }

  protected onTagsClick(sub: SubscriptionListItem): void {
    const data: TagPickerDialogData = {
      availableTags: this.tags(),
      selectedTagIds: sub.tagIds,
    };

    this.dialog
      .open<TagPickerDialogComponent, TagPickerDialogData, TagPickerDialogResult>(
        TagPickerDialogComponent,
        { width: DESKTOP_DIALOG_WIDTH, maxWidth: DESKTOP_DIALOG_MAX_WIDTH, data },
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((selectedTagIds) => {
        if (selectedTagIds === undefined) return;
        this.subscriptionService
          .assignTags(sub.id, selectedTagIds)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ error: () => undefined });
      });
  }

  protected openViewer(sub: SubscriptionListItem): void {
    this.omegaViewerLauncher
      .open({ kind: 'SUBSCRIPTION', id: sub.id }, this.selectedWallet()?.effectiveMonth)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (result.mutated) this.subscriptionService.loadSubscriptions();
      });
  }

  private toListItem(sub: Subscription): SubscriptionListItem {
    const creditCardNameById = new Map(this.creditCards().map((card) => [card.id, card.name]));
    const tagNameById = new Map(this.tags().map((tag) => [tag.id, tag.name]));
    const formatAmount = this.amountFormatter(sub.currency);
    const tagIds = sub.tagIds ?? [];

    // Sorted ascending → chronological timeline (oldest first) for display.
    const versions = [...sub.versions].sort((a, b) =>
      a.effectiveMonth.localeCompare(b.effectiveMonth),
    );
    // Resolve the amount IN EFFECT for the wallet in context (its effectiveMonth),
    // falling back to the current month when no wallet is selected. Never blindly
    // the newest version.
    const amountValue = resolveCurrentAmount(sub.versions, this.targetMonth());
    const hasMultipleVersions = versions.length > 1;
    const firstAmount = Number(versions[0]?.amount ?? amountValue);
    const isActive = sub.endMonth === null;
    const ratios = this.ownerRatios();
    // Presence of a share marks the split: a ratio of 0 or 1 is still a split.
    const ratio = ratios?.get(sub.id);
    const period = hasMultipleVersions ? 'current · per month' : 'per month';

    return {
      id: sub.id,
      description: sub.description,
      currency: sub.currency,
      creditCardId: sub.creditCardId,
      creditCardLabel:
        sub.creditCard?.name
        ?? (sub.creditCardId ? (creditCardNameById.get(sub.creditCardId) ?? sub.creditCardId) : null),
      state: sub.state,
      stateLabel: sub.state === 'PREVIEW' ? 'Preview' : 'Production',
      flag: sub.flag,
      isSpecial: sub.flag === 'SUBSCRIPTION_DELETE_IGNORE_DATE_VALIDATION',
      amountValue,
      canSplit:
        this.registeredAmountOf(sub) !== null && this.splitShare.canSplit('SUBSCRIPTION', sub.id),
      amount: formatAmount(amountValue),
      ownAmount:
        ratio === undefined
          ? null
          : formatAmount(ownerAmountCents(Math.round(amountValue * 100), ratio) / 100),
      // Until the shares are known the price must not pass for the owner's part.
      periodLabel: ratios ? period : `full · ${period}`,
      startMonthValue: sub.startMonth,
      startMonth: this.formatMonth(sub.startMonth),
      endMonth: sub.endMonth ? this.formatMonth(sub.endMonth) : null,
      isActive,
      statusLabel: isActive ? 'ACTIVE' : 'CLOSED',
      versionCount: versions.length,
      hasMultipleVersions,
      amountTrend:
        hasMultipleVersions && firstAmount !== amountValue
          ? `${formatAmount(firstAmount)} → ${formatAmount(amountValue)}`
          : null,
      versions: versions.map((v) => ({
        effectiveMonth: this.formatMonth(v.effectiveMonth),
        amount: formatAmount(Number(v.amount)),
      })),
      tagIds,
      tagChips: toTagChips(tagIds, tagNameById),
    };
  }

  private totalsFor(state: SubscriptionState): SubscriptionTotals {
    const ratios = this.ownerRatios();
    let ownCents = 0;
    let fullCents = 0;

    for (const item of this.subscriptionItems()) {
      if (!item.isActive || item.state !== state) continue;
      const cents = Math.round(item.amountValue * 100);
      fullCents += cents;
      ownCents += ownerAmountCents(cents, ratios?.get(item.id) ?? 1);
    }

    return {
      own: ratios ? formatBrl(ownCents / 100) : UNKNOWN_TOTAL,
      full: formatBrl(fullCents / 100),
    };
  }

  private amountFormatter(currency: string): (value: number) => string {
    const formatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency });
    return (value) => formatter.format(value);
  }

  private formatMonth(value: string): string {
    const [year, month] = value.split('-').map(Number);
    return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
      new Date(Date.UTC(year, month - 1, 1)),
    );
  }

  private resetForm(): void {
    this.editingSubscriptionId$.next(null);
    this.newSubscriptionTagIds.set([]);
    this.form.controls.currency.enable();
    this.form.controls.creditCardId.enable();
    this.form.controls.effectiveMonth.enable();
    this.form.controls.state.enable();
    this.form.controls.specialSubscription.enable();
    this.form.reset({
      description: '',
      amount: 0,
      currency: 'BRL',
      creditCardId: '',
      effectiveMonth: this.currentMonth(),
      state: 'PRODUCTION',
      specialSubscription: false,
    });
  }

  private currentMonth(): string {
    return new Date().toISOString().slice(0, 7);
  }

  /**
   * The month that anchors amount resolution and edits: the selected wallet's
   * effectiveMonth, or the current month when no wallet is in context.
   */
  private targetMonth(): string {
    return this.selectedWallet()?.effectiveMonth ?? this.currentMonth();
  }

  private isFutureMonth(value: string): boolean {
    return value > this.currentMonth();
  }

  /**
   * Creates the subscription, then — only if tags were picked in the create form — issues an
   * immediate follow-up `assignTags`. The backend's create endpoint has no `tagIds` field
   * (confirmed: `SubscriptionRequestDto` doesn't have one), so this is a 2-request sequence
   * rather than a single atomic create.
   *
   * The form resets as soon as `create()` itself resolves — NOT after the whole chain —
   * so a failure in the follow-up `assignTags` can't leave the form stuck on stale "create"
   * data. Without this, resubmitting after a tag-assign failure would create a second,
   * duplicate, untagged subscription (the first one already exists, just untagged). If
   * `assignTags` does fail, the error still surfaces via `error$`; the user tags the
   * (already-created, already-listed) subscription manually from its row's "Manage tags" button.
   */
  private createSubscription(input: {
    readonly description: string;
    readonly amount: number;
    readonly currency: string;
    readonly creditCardId?: string;
    readonly effectiveMonth: string;
    readonly state: SubscriptionState;
    readonly flag: SubscriptionFlag;
  }): void {
    const tagIds = this.newSubscriptionTagIds();

    this.subscriptionService
      .create(input)
      .pipe(
        tap(() => this.resetForm()),
        switchMap((created) =>
          tagIds.length > 0 ? this.subscriptionService.assignTags(created.id, tagIds) : of(created),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({ error: () => undefined });
  }
}
