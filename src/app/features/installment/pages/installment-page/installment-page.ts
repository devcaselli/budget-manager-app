import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { debounceTime, merge, of, switchMap } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { BrlCurrencyPipe } from '@shared/pipes/brl-currency.pipe';
import { WalletService } from '@features/wallet/services/wallet.service';
import { TagService } from '@features/tag/services/tag.service';
import {
  TagPickerDialogComponent,
  TagPickerDialogData,
  TagPickerDialogResult,
} from '@shared/components/tag-picker-dialog/tag-picker-dialog.component';
import { DESKTOP_DIALOG_MAX_WIDTH, DESKTOP_DIALOG_WIDTH } from '@shared/constants/dialog.constants';
import { SplitShareController } from '@features/share/services/split-share.controller';
import { countInstallments, InstallmentCount } from '@shared/utils/installment-count';
import { matchesNameOrTag } from '@shared/utils/search-filter';
import { TagChip, toTagChips } from '@shared/utils/tag-chips';
import { OmegaViewerLauncher } from '@shared/components/omega-viewer/omega-viewer-launcher';

import { InstallmentService } from '../../services/installment.service';
import { resolveEffectiveInstallmentValue } from '../../utils/resolve-effective-installment-value';
import { Installment, InstallmentSortOrder, PatchInstallmentRequest, SaveInstallmentRequest } from '../../models/installment';
import {
  InstallmentDeleteDialogComponent,
  InstallmentDeleteDialogData,
} from '../../components/installment-delete-dialog/installment-delete-dialog.component';
import {
  InstallmentCreateDialogComponent,
  InstallmentCreateDialogData,
  InstallmentCreateDialogResult,
} from '../../components/installment-create-dialog/installment-create-dialog.component';
import {
  InstallmentEditDialogComponent,
  InstallmentEditDialogCreditCard,
  InstallmentEditDialogData,
  InstallmentEditDialogResult,
} from '../../components/installment-edit-dialog/installment-edit-dialog.component';
import {
  InstallmentNotesDialogComponent,
  InstallmentNotesDialogData,
  InstallmentNotesDialogResult,
} from '../../components/installment-notes-dialog/installment-notes-dialog.component';
import {
  InstallmentFinishedDialogComponent,
  InstallmentFinishedDialogData,
} from '../../components/installment-finished-dialog/installment-finished-dialog.component';


interface InstallmentListItem {
  readonly id: string;
  readonly description: string;
  readonly details: string | null | undefined;
  readonly currency: string;
  readonly shared: boolean;
  readonly creditCardId: string;
  readonly creditCardName: string;
  readonly purchaseDate: string;
  readonly purchaseDateLabel: string;
  readonly sourceEffectiveMonth: string;
  readonly currentInstallment: number;
  readonly totalInstallments: number;
  readonly progressPct: number;
  readonly originalInstallmentValue: number;
  readonly originalValue: number;
  readonly canSplit: boolean;
  readonly installmentValue: number;
  readonly remainingAmount: number;
  readonly lastInstallmentDate: string;
  readonly tagIds: readonly string[];
  readonly tagChips: readonly TagChip[];
}

interface MonthlyLoad {
  readonly label: string;
  readonly total: number;
  readonly height: string;
}

interface TooltipState {
  readonly label: string;
  readonly total: number;
  readonly x: number;
  readonly y: number;
}

type MonthLoadScope = 'total' | 'paged';

const MONTH_LABEL_FORMAT = new Intl.DateTimeFormat('en-US', { month: '2-digit', year: '2-digit', timeZone: 'UTC' });

@Component({
  selector: 'app-installment-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrlCurrencyPipe, MatIconModule, ReactiveFormsModule],
  providers: [SplitShareController],
  templateUrl: './installment-page.html',
  styleUrl: './installment-page.scss',
})
export class InstallmentPage {
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly installmentService = inject(InstallmentService);
  private readonly walletService = inject(WalletService);
  private readonly tagService = inject(TagService);
  private readonly omegaViewerLauncher = inject(OmegaViewerLauncher);
  private readonly splitShare = inject(SplitShareController);

  private readonly installments = toSignal(this.installmentService.installments$, { initialValue: [] });
  private readonly allInstallments = toSignal(this.installmentService.allInstallments$, { initialValue: [] });
  protected readonly creditCards = toSignal(this.installmentService.creditCards$, { initialValue: [] });
  private readonly selectedWallet = toSignal(this.walletService.selectedWallet$, { initialValue: null });
  private readonly tags = toSignal(this.tagService.tags$, { initialValue: [] });

  protected readonly tooltip = signal<TooltipState | null>(null);
  protected readonly notesTooltip = signal<{ text: string; x: number; y: number } | null>(null);
  protected readonly isLoading = toSignal(this.installmentService.loading$, { initialValue: false });
  protected readonly deletingId = toSignal(this.installmentService.deleting$, { initialValue: null });
  protected readonly isSaving = toSignal(this.installmentService.saving$, { initialValue: false });
  protected readonly errorMessage = toSignal(this.installmentService.error$, { initialValue: null });
  protected readonly monthLoadScope = signal<MonthLoadScope>('total');
  protected readonly filter = toSignal(this.installmentService.filter$, {
    initialValue: { creditCardId: null, sort: 'ENDING_SOON' as InstallmentSortOrder, page: 0, size: 7 },
  });
  protected readonly pagination = toSignal(this.installmentService.pagination$, {
    initialValue: { page: 0, size: 7, totalElements: 0, totalPages: 0 },
  });

  /** Month every progress figure is measured against: the selected wallet's, matching the month
   * the backend filters the list by. The browser's month only stands in while there is no wallet. */
  private readonly currentMonthKey = computed(
    () => this.selectedWallet()?.effectiveMonth || this.buildCurrentMonthKey(),
  );

  /** Debounced client-side search, no HTTP — Reactive Forms for consistency with Expense's
   * filter pattern (Installment/Subscription previously used a raw `[value]`+`(input)` signal). */
  protected readonly searchControl = new FormControl('', { nonNullable: true });
  protected readonly searchTerm = toSignal(
    this.searchControl.valueChanges.pipe(debounceTime(150)),
    { initialValue: '' },
  );

  // Memoized on its own — depends only on tags(), so it's not rebuilt when listItems
  // recomputes for unrelated reasons (installments/creditCards changing).
  private readonly tagMap = computed<ReadonlyMap<string, string>>(
    () => new Map(this.tags().map((t) => [t.id, t.name])),
  );

  protected readonly listItems = computed<readonly InstallmentListItem[]>(() => {
    const cardMap = this.buildCreditCardMap();
    const tagMap = this.tagMap();
    return this.installments().map((inst) => this.toListItem(inst, cardMap, tagMap));
  });

  // Same mapping as `listItems`, but over `allInstallments()` — the wallet's full,
  // unpaginated set (`GET .../wallet/{id}/all`, already fetched alongside the paged
  // response for the totals above). Only `listItems` (page-scoped) existed here before,
  // so searching only ever matched whatever 7 items the current page happened to hold —
  // an installment outside that page could never be found by name/tag, no matter how
  // exact the query was. Kept as its own computed (not merged into `listItems`) so the
  // common no-search path stays cheap: it only runs the extra `.map()` while a query is
  // active (see `filteredListItems` below).
  private readonly allListItems = computed<readonly InstallmentListItem[]>(() => {
    const cardMap = this.buildCreditCardMap();
    const tagMap = this.tagMap();
    return this.allInstallments().map((inst) => this.toListItem(inst, cardMap, tagMap));
  });

  protected readonly filteredListItems = computed<readonly InstallmentListItem[]>(() => {
    const query = this.searchTerm();
    // No query: show the current server-side page as-is (existing pagination behavior,
    // unchanged). Query active: search the wallet's FULL set, not just the loaded page —
    // otherwise an installment sitting on page 2+ can never match, regardless of query.
    const source = query.trim() ? this.allListItems() : this.listItems();
    return source.filter((item) =>
      matchesNameOrTag({ name: item.description, tagChips: item.tagChips }, query),
    );
  });
  protected readonly hasCreditCards = computed(() => this.creditCards().length > 0);
  protected readonly createInstallmentBlockerMessage = computed(() => {
    if (!this.selectedWallet()) {
      return 'Select a wallet before creating an installment.';
    }

    if (!this.hasCreditCards()) {
      return 'You need at least one registered credit card before creating installments.';
    }

    return null;
  });
  protected readonly canOpenCreateDialog = computed(() =>
    !!this.selectedWallet() && this.hasCreditCards() && !this.isSaving(),
  );
  protected readonly hasSelectedWallet = computed(() => !!this.selectedWallet());

  // ── Hero KPIs ────────────────────────────────────────────────────────────

  protected readonly openCount = computed(() => this.pagination().totalElements);

  protected readonly outstandingTotal = computed(() => this.computeOutstanding(this.allInstallments()));
  protected readonly outstandingPaged = computed(() => this.computeOutstanding(this.installments()));

  protected readonly thisCycleTotal = computed(() => this.computeThisCycle(this.allInstallments()));
  protected readonly thisCyclePaged = computed(() => this.computeThisCycle(this.installments()));

  protected readonly nextFinish = computed(() => {
    const dates = this.installments().map((inst) => inst.lastInstallmentDate);
    if (!dates.length) return '—';
    const earliest = dates.sort()[0];
    return this.formatMonthKey(earliest!);
  });

  protected readonly hasPrev = computed(() => this.pagination().page > 0);
  protected readonly hasNext = computed(() => this.pagination().page < this.pagination().totalPages - 1);
  protected readonly pageLabel = computed(() => {
    const p = this.pagination();
    if (p.totalElements === 0) return '0 results';
    const from = p.page * p.size + 1;
    const to = Math.min((p.page + 1) * p.size, p.totalElements);
    return `${from}–${to} of ${p.totalElements}`;
  });

  // ── Schedule chart ────────────────────────────────────────────────────────

  private readonly monthLoadInstallments = computed(() =>
    this.monthLoadScope() === 'total' ? this.allInstallments() : this.installments(),
  );

  protected readonly scheduleMonths = computed<readonly MonthlyLoad[]>(() => {
    const installments = this.monthLoadInstallments();
    if (!installments.length) return [];

    const lastMonth = installments.map((inst) => inst.lastInstallmentDate).sort().at(-1)!;
    const months = this.buildMonthRange(this.currentMonthKey(), lastMonth);
    const totals = months.map((key) =>
      installments.reduce(
        (acc, inst) => acc + (this.isActiveInMonth(inst, key) ? inst.effectiveInstallmentValue : 0),
        0,
      ),
    );
    const max = Math.max(...totals, 0);

    return months.map((key, idx) => ({
      label: this.formatMonthKey(key),
      total: totals[idx]!,
      height: max > 0 ? `${Math.max((totals[idx]! / max) * 100, totals[idx]! > 0 ? 4 : 0)}%` : '0%',
    }));
  });

  constructor() {
    effect(() => {
      const walletId = this.selectedWallet()?.id ?? null;
      this.installmentService.loadByWalletId(walletId);
    });

    this.tagService.loadAll();
  }

  // ── Filter / pagination actions ───────────────────────────────────────────

  protected onCreditCardFilterChange(creditCardId: string): void {
    this.installmentService.setFilter({ creditCardId: creditCardId || null });
  }

  protected onSortToggle(): void {
    const current = this.filter().sort;
    this.installmentService.setFilter({ sort: current === 'ENDING_SOON' ? 'ENDING_LATE' : 'ENDING_SOON' });
  }

  protected setMonthLoadScope(scope: MonthLoadScope): void {
    this.monthLoadScope.set(scope);
  }

  protected onPrevPage(): void {
    const page = this.pagination().page;
    if (page > 0) this.installmentService.setFilter({ page: page - 1 });
  }

  protected onNextPage(): void {
    const { page, totalPages } = this.pagination();
    if (page < totalPages - 1) this.installmentService.setFilter({ page: page + 1 });
  }

  // ── Dialog actions ────────────────────────────────────────────────────────

  protected onSplitClick(item: InstallmentListItem): void {
    if (!item.canSplit) return;
    this.splitShare.open(
      {
        sourceType: 'INSTALLMENT',
        id: item.id,
        name: item.description,
        currency: item.currency,
        originalValue: item.originalValue,
        installmentValue: item.originalInstallmentValue,
      },
      () => this.installmentService.loadByWalletId(this.selectedWallet()?.id ?? null),
    );
  }

  protected onNewClick(): void {
    if (!this.canOpenCreateDialog()) {
      return;
    }

    const data: InstallmentCreateDialogData = { creditCards: this.creditCards() };

    const dialogRef = this.dialog.open<
      InstallmentCreateDialogComponent,
      InstallmentCreateDialogData,
      InstallmentCreateDialogResult
    >(InstallmentCreateDialogComponent, { width: '32rem', maxWidth: 'calc(100vw - 2rem)', data });

    merge(dialogRef.componentInstance.submitted, dialogRef.afterClosed())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (result) this.saveInstallment(result);
      });
  }

  protected onFinishedClick(): void {
    const wallet = this.selectedWallet();
    if (!wallet) {
      return;
    }

    const data: InstallmentFinishedDialogData = {
      walletId: wallet.id,
      creditCards: this.creditCards() as readonly InstallmentEditDialogCreditCard[],
    };

    this.dialog.open<InstallmentFinishedDialogComponent, InstallmentFinishedDialogData>(
      InstallmentFinishedDialogComponent,
      { width: '40rem', maxWidth: 'calc(100vw - 2rem)', data },
    );
  }

  protected onExportClick(): void {
    const wallet = this.selectedWallet();
    if (!wallet) return;

    this.installmentService
      .exportByWalletId(wallet.id, this.filter())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => this.triggerDownload(blob),
        error: () => undefined,
      });
  }

  private triggerDownload(blob: Blob): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'installments.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  protected onNotesClick(item: InstallmentListItem): void {
    const data: InstallmentNotesDialogData = {
      description: item.description,
      details: item.details,
    };

    this.dialog
      .open<InstallmentNotesDialogComponent, InstallmentNotesDialogData, InstallmentNotesDialogResult>(
        InstallmentNotesDialogComponent,
        {
          width: '28rem',
          maxWidth: 'calc(100vw - 2rem)',
          data,
          // Fix (post-consolidated-review Major 5): replaces the template's raw `autofocus`
          // attribute (flagged by @angular-eslint/template/no-autofocus — it fires before
          // Angular/CDK's own focus-trap setup and bypasses focus-restoration on close).
          // MatDialogConfig.autoFocus takes a CSS selector and defers to CDK's dialog focus
          // management, which is what the close-button/first-tabbable default would have
          // skipped past — the notes textarea, not the close button, is the intended target.
          autoFocus: 'textarea#ind-details',
        },
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (result != null) this.patchInstallment(item.id, result);
      });
  }

  protected onEditClick(item: InstallmentListItem): void {
    const data: InstallmentEditDialogData = {
      id: item.id,
      description: item.description,
      installmentValue: item.installmentValue,
      installmentNumber: item.totalInstallments,
      purchaseDate: item.purchaseDate,
      sourceEffectiveMonth: item.sourceEffectiveMonth,
      creditCardId: item.creditCardId,
      creditCards: this.creditCards() as readonly InstallmentEditDialogCreditCard[],
    };

    this.dialog
      .open<InstallmentEditDialogComponent, InstallmentEditDialogData, InstallmentEditDialogResult>(
        InstallmentEditDialogComponent,
        { width: '32rem', maxWidth: 'calc(100vw - 2rem)', data },
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (result != null) this.patchInstallment(item.id, result);
      });
  }

  protected onTagsClick(item: InstallmentListItem): void {
    const data: TagPickerDialogData = {
      availableTags: this.tags(),
      selectedTagIds: item.tagIds,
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
        this.installmentService
          .assignTags(item.id, selectedTagIds)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ error: () => undefined });
      });
  }

  protected openViewer(item: InstallmentListItem): void {
    const wallet = this.selectedWallet();
    const walletId = wallet?.id ?? null;
    this.omegaViewerLauncher
      .open({ kind: 'INSTALLMENT', id: item.id }, wallet?.effectiveMonth)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (result.mutated) this.installmentService.loadByWalletId(walletId);
      });
  }

  protected onDeleteClick(item: InstallmentListItem): void {
    const data: InstallmentDeleteDialogData = { description: item.description };

    this.dialog
      .open<InstallmentDeleteDialogComponent, InstallmentDeleteDialogData, boolean>(
        InstallmentDeleteDialogComponent,
        { width: '28rem', maxWidth: 'calc(100vw - 2rem)', data },
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        if (confirmed) this.deleteInstallment(item.id);
      });
  }

  protected showNotesTooltip(event: MouseEvent, text: string): void {
    this.notesTooltip.set({ text, x: event.clientX, y: event.clientY });
  }

  protected moveNotesTooltip(event: MouseEvent): void {
    const current = this.notesTooltip();
    if (current) this.notesTooltip.set({ ...current, x: event.clientX, y: event.clientY });
  }

  protected hideNotesTooltip(): void {
    this.notesTooltip.set(null);
  }

  protected showTooltip(event: MouseEvent, month: MonthlyLoad): void {
    this.tooltip.set({ label: month.label, total: month.total, x: event.clientX, y: event.clientY });
  }

  protected moveTooltip(event: MouseEvent): void {
    const current = this.tooltip();
    if (current) this.tooltip.set({ ...current, x: event.clientX, y: event.clientY });
  }

  protected hideTooltip(): void {
    this.tooltip.set(null);
  }

  /**
   * Creates the installment, then — only if tags were picked in the create dialog — issues an
   * immediate follow-up `assignTags`. The backend's create endpoint has no `tagIds` field
   * (confirmed: `SaveStandaloneInstallmentRequestDto` doesn't have one), so this is a 2-request
   * sequence rather than a single atomic create. If the second request fails, the installment
   * still exists untagged; the error surfaces via `error$` and the user can tag it manually
   * from the row's "Manage tags" button.
   */
  private saveInstallment(result: InstallmentCreateDialogResult): void {
    const request: SaveInstallmentRequest = {
      description: result.description,
      currency: result.currency,
      installmentNumber: result.installmentNumber,
      purchaseDate: result.purchaseDate,
      creditCardId: result.creditCardId,
      sourceEffectiveMonth: result.sourceEffectiveMonth,
      ...(result.installmentValue != null ? { installmentValue: result.installmentValue } : {}),
      ...(result.originalValue != null ? { originalValue: result.originalValue } : {}),
    };

    this.installmentService
      .save(request)
      .pipe(
        switchMap((created) =>
          result.tagIds.length > 0
            ? this.installmentService.assignTags(created.id, result.tagIds)
            : of(created),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({ error: () => undefined });
  }

  private patchInstallment(id: string, result: PatchInstallmentRequest): void {
    this.installmentService
      .patch(id, result)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });
  }

  private deleteInstallment(id: string): void {
    this.installmentService
      .delete(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });
  }

  private toListItem(
    inst: Installment,
    cardMap: ReadonlyMap<string, string>,
    tagMap: ReadonlyMap<string, string>,
  ): InstallmentListItem {
    const current = this.elapsedCharges(inst);
    const remaining = inst.installmentNumber - current;
    const effectiveInstallmentValue = resolveEffectiveInstallmentValue(inst);
    const progressPct =
      inst.installmentNumber > 0
        ? Math.min(Math.round((current / inst.installmentNumber) * 100), 100)
        : 0;
    const tagIds = inst.tagIds ?? [];

    return {
      id: inst.id,
      description: inst.description,
      details: inst.details,
      currency: inst.currency,
      shared: inst.shared,
      creditCardId: inst.creditCardId,
      creditCardName: cardMap.get(inst.creditCardId) ?? inst.creditCardId,
      purchaseDate: inst.purchaseDate,
      sourceEffectiveMonth: inst.sourceEffectiveMonth,
      purchaseDateLabel: this.formatDate(inst.purchaseDate),
      currentInstallment: current,
      totalInstallments: inst.installmentNumber,
      progressPct,
      originalInstallmentValue: inst.installmentValue,
      originalValue: inst.originalValue,
      // Not for expense-born installments (they have a source wallet) until the API is fixed:
      // splitting a paid one reopens the expense and reverting does not restore it (R4-10).
      canSplit: !inst.sourceWalletId && this.splitShare.canSplit('INSTALLMENT', inst.id),
      installmentValue: effectiveInstallmentValue,
      remainingAmount: effectiveInstallmentValue * Math.max(remaining, 0),
      lastInstallmentDate: this.formatMonthKey(inst.lastInstallmentDate),
      tagIds,
      tagChips: toTagChips(tagIds, tagMap),
    };
  }

  protected sharedValueTooltip(item: InstallmentListItem): string {
    const original = new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: item.currency,
    }).format(item.originalInstallmentValue);
    return `Active value sharing is enabled. The original installment value is ${original}.`;
  }

  private computeOutstanding(installments: readonly Installment[]): number {
    return installments.reduce((acc, inst) => {
      const remaining = this.remainingCharges(inst);
      return acc + resolveEffectiveInstallmentValue(inst) * remaining;
    }, 0);
  }

  private computeThisCycle(installments: readonly Installment[]): number {
    return installments
      .filter((inst) => this.isActiveInMonth(inst, this.currentMonthKey()))
      .reduce((acc, inst) => acc + resolveEffectiveInstallmentValue(inst), 0);
  }

  private elapsedCharges(inst: Installment): number {
    return this.countCharges(inst).elapsed;
  }

  private remainingCharges(inst: Installment): number {
    return this.countCharges(inst).remaining;
  }

  private countCharges(inst: Installment): InstallmentCount {
    return countInstallments(inst.sourceEffectiveMonth, inst.installmentNumber, this.currentMonthKey());
  }

  private isActiveInMonth(inst: Installment, monthKey: string): boolean {
    return monthKey >= inst.sourceEffectiveMonth && monthKey <= inst.lastInstallmentDate;
  }

  private buildMonthRange(from: string, to: string): readonly string[] {
    const months: string[] = [];
    let current = this.parseMonthKey(from);
    const end = this.parseMonthKey(to);

    while (
      current.getFullYear() < end.getFullYear() ||
      (current.getFullYear() === end.getFullYear() && current.getMonth() <= end.getMonth())
    ) {
      months.push(this.monthKey(current));
      current = new Date(current.getFullYear(), current.getMonth() + 1, 1);
    }

    return months;
  }

  private buildCreditCardMap(): ReadonlyMap<string, string> {
    return new Map(this.creditCards().map((c) => [c.id, c.name]));
  }

  private buildCurrentMonthKey(): string {
    return this.monthKey(new Date());
  }

  private monthKey(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  private parseMonthKey(key: string): Date {
    const [year, month] = key.split('-').map(Number);
    return new Date(year!, month! - 1, 1);
  }

  private formatMonthKey(key: string): string {
    const date = this.parseMonthKey(key);
    return MONTH_LABEL_FORMAT.format(date);
  }

  private formatDate(isoDate: string): string {
    const date = new Date(`${isoDate}T00:00:00Z`);
    return new Intl.DateTimeFormat('en-US', { month: '2-digit', year: '2-digit', timeZone: 'UTC' }).format(date);
  }
}
