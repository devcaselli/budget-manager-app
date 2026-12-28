import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  OnInit,
} from '@angular/core';
import { UpperCasePipe } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';

import { BulletService } from '@features/bullet/services/bullet.service';
import { ExpenseService } from '@features/expense/services/expense.service';
import { ShareService } from '@features/share/services/share.service';
import { subscriptionOwnerRatios } from '@features/subscription/utils/subscription-owner-ratios';
import { InstallmentService } from '@features/installment/services/installment.service';
import { resolveEffectiveInstallmentValue } from '@features/installment/utils/resolve-effective-installment-value';
import { SubscriptionService } from '@features/subscription/services/subscription.service';
import { WalletService } from '@features/wallet/services/wallet.service';
import {
  expensesOwnerTotal,
  heatmapLevel,
  subscriptionsOwnerTotalForMonth,
  subscriptionsTotalForMonth,
} from '@features/dashboard/dashboard.calculations';
import { formatBrl } from '@shared/utils/currency';
import { BrlCurrencyPipe } from '@shared/pipes/brl-currency.pipe';
import { BrDatePipe } from '@shared/pipes/br-date.pipe';
import { ChartPeriod } from '@features/expense/models/expense';
import { switchMap } from 'rxjs';

interface DonutLegendItem {
  readonly label: string;
  readonly sublabel: string;
  readonly value: string;
  readonly color: string;
}

interface RecentExpense {
  readonly id: string;
  readonly name: string;
  readonly purchaseDate: string;
  readonly cost: number;
  readonly bulletLabel: string;
  readonly statusLabel: string;
}

interface MonthBar {
  readonly label: string;
  readonly height: string;
  readonly total: number;
}

interface SubsWalletPoint {
  readonly label: string;
  readonly monthKey: string;
  readonly walletSpent: number;
  readonly subsAmount: number;
  readonly x: number;
  readonly walletY: number;
  readonly subsY: number;
}

interface SpendingPoint extends MonthBar {
  readonly x: number;
  readonly y: number;
}

interface HeatmapCell {
  readonly className: string;
  readonly label: string;
}

type ChartMode = 'line' | 'bars';

const CHART_WIDTH = 600;
const CHART_LEFT = 28;
const CHART_RIGHT = 572;
const CHART_TOP = 24;
const CHART_BOTTOM = 186;

@Component({
  selector: 'app-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrlCurrencyPipe, BrDatePipe, UpperCasePipe],
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss',
})
export class DashboardPage implements OnInit {
  private readonly bulletService = inject(BulletService);
  private readonly expenseService = inject(ExpenseService);
  private readonly installmentService = inject(InstallmentService);
  private readonly subscriptionService = inject(SubscriptionService);
  private readonly walletService = inject(WalletService);
  private readonly shareService = inject(ShareService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly selectedWallet = toSignal(this.walletService.selectedWallet$, {
    initialValue: null,
  });
  private readonly wallets = toSignal(this.walletService.wallets$, { initialValue: [] });
  private readonly bullets = toSignal(this.bulletService.bullets$, { initialValue: [] });
  /** Expenses for current wallet — used in hero metrics and recent list */
  private readonly expenses = toSignal(this.expenseService.expenses$, { initialValue: [] });
  /** Cross-wallet expenses — used in charts only */
  private readonly allExpenses = toSignal(this.expenseService.allExpenses$, { initialValue: [] });

  /** walletId → effectiveMonth map, rebuilt only when wallets list changes — O(n) */
  private readonly walletEffectiveMonthMap = computed(() => {
    const map = new Map<string, string>();
    for (const w of this.wallets()) {
      if (w.effectiveMonth) map.set(w.id, w.effectiveMonth);
    }
    return map;
  });
  private readonly installments = toSignal(this.installmentService.allInstallments$, {
    initialValue: [],
  });
  private readonly subscriptions = toSignal(this.subscriptionService.subscriptions$, {
    initialValue: [],
  });

  /** `null` until this page's load succeeds: what the service held before may be partial. */
  private readonly shares = toSignal(
    this.shareService.loaded$.pipe(switchMap(() => this.shareService.shares$)),
    { initialValue: null },
  );
  private readonly sharesError = toSignal(this.shareService.error$, { initialValue: null });
  protected readonly sharesUnavailable = computed(
    () => this.shares() === null && this.sharesError() !== null,
  );

  protected readonly chartPeriod = signal<ChartPeriod>('12');

  protected readonly isLoadingExpenses = toSignal(this.expenseService.loading$, {
    initialValue: false,
  });

  protected readonly wallet = this.selectedWallet;

  protected readonly chartMode = signal<ChartMode>('line');
  protected readonly hoveredSpendingPoint = signal<SpendingPoint | null>(null);

  /** Topbar sync for refresh timestamp */
  protected readonly lastSync = signal('—');

  protected readonly spendingPoints = computed<readonly SpendingPoint[]>(() => {
    const months = this.lastNMonths();
    const walletMonthMap = this.walletEffectiveMonthMap();
    const totalsByMonth = new Map<string, number>();

    for (const expense of this.allExpenses()) {
      const key = walletMonthMap.get(expense.walletId) ?? null;
      if (!key) continue;
      totalsByMonth.set(key, (totalsByMonth.get(key) ?? 0) + Number(expense.cost));
    }

    const totals = months.map((month) => totalsByMonth.get(month.key) ?? 0);
    const max = Math.max(...totals, 0);
    const usableHeight = CHART_BOTTOM - CHART_TOP;
    const chartInnerWidth = CHART_RIGHT - CHART_LEFT;
    const step = months.length > 1 ? chartInnerWidth / (months.length - 1) : chartInnerWidth;

    return months.map((month, index) => {
      const total = totals[index];
      const ratio = max > 0 ? total / max : 0;
      return {
        label: month.label,
        total,
        height: `${Math.max(ratio * 100, total > 0 ? 4 : 0)}%`,
        x: Math.round(CHART_LEFT + index * step),
        y: Math.round(CHART_BOTTOM - ratio * usableHeight),
      };
    });
  });

  protected readonly monthBars = computed<readonly MonthBar[]>(() =>
    this.spendingPoints().map(({ label, total, height }) => ({ label, total, height })),
  );

  protected readonly subsWalletPoints = computed<readonly SubsWalletPoint[]>(() => {
    const months = this.lastNMonths();
    const walletMonthMap = this.walletEffectiveMonthMap();

    // Expenses grouped by wallet effectiveMonth
    const spentByMonth = new Map<string, number>();
    for (const expense of this.allExpenses()) {
      const key = walletMonthMap.get(expense.walletId) ?? null;
      if (!key) continue;
      spentByMonth.set(key, (spentByMonth.get(key) ?? 0) + Number(expense.cost));
    }

    const raw = months.map((month) => {
      const walletSpent = spentByMonth.get(month.key) ?? 0;
      const subsAmount = subscriptionsTotalForMonth(this.subscriptions(), month.key);
      return { label: month.label, monthKey: month.key, walletSpent, subsAmount };
    });

    const maxVal = Math.max(...raw.map((p) => Math.max(p.walletSpent, p.subsAmount)), 1);
    const step = months.length > 1 ? (CHART_RIGHT - CHART_LEFT) / (months.length - 1) : (CHART_RIGHT - CHART_LEFT);
    const usable = CHART_BOTTOM - CHART_TOP;

    return raw.map((p, i) => ({
      ...p,
      x: Math.round(CHART_LEFT + i * step),
      walletY: Math.round(CHART_BOTTOM - (p.walletSpent / maxVal) * usable),
      subsY: Math.round(CHART_BOTTOM - (p.subsAmount / maxVal) * usable),
    }));
  });

  protected readonly hoveredSubsWalletPoint = signal<SubsWalletPoint | null>(null);

  protected readonly subsWalletLinePath = computed(() => {
    const pts = this.subsWalletPoints();
    if (!pts.length) return { wallet: '', subs: '' };
    return {
      wallet: pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.walletY}`).join(' '),
      subs: pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.subsY}`).join(' '),
    };
  });

  protected readonly subsWalletAreaPath = computed(() => {
    const { wallet, subs } = this.subsWalletLinePath();
    if (!wallet) return { wallet: '', subs: '' };
    return {
      wallet: `${wallet} L${CHART_RIGHT},${CHART_BOTTOM} L${CHART_LEFT},${CHART_BOTTOM} Z`,
      subs: `${subs} L${CHART_RIGHT},${CHART_BOTTOM} L${CHART_LEFT},${CHART_BOTTOM} Z`,
    };
  });

  /** The owner's part; `null` while the shares are unknown. The id check keeps the previous
   * wallet's list out while the next one is still loading. */
  protected readonly subsCurrentWalletSpent = computed(() => {
    const shares = this.shares();
    if (!shares) return null;
    const walletId = this.selectedWallet()?.id;
    return expensesOwnerTotal(
      this.expenses().filter((e) => e.walletId === walletId),
      shares,
    );
  });

  /** The owner's part, computed as in the subscription page; `null` while shares are unknown. */
  protected readonly subsCurrentMonthAmount = computed(() => {
    const shares = this.shares();
    if (!shares) return null;
    const month = this.currentMonthKey();
    return subscriptionsOwnerTotalForMonth(
      this.subscriptions(),
      month,
      subscriptionOwnerRatios(shares, month),
    );
  });

  protected readonly subsSharePct = computed(() => {
    const amount = this.subsCurrentMonthAmount();
    if (amount === null) return null;
    const budget = this.selectedWallet()?.budget ?? 0;
    if (budget <= 0) return '0.0';
    return ((amount / budget) * 100).toFixed(1);
  });

  protected showSubsWalletTooltip(point: SubsWalletPoint): void {
    this.hoveredSubsWalletPoint.set(point);
  }

  protected hideSubsWalletTooltip(): void {
    this.hoveredSubsWalletPoint.set(null);
  }

  protected subsTooltipX(point: SubsWalletPoint): number {
    if (point.x > CHART_WIDTH - 150) return point.x - 140;
    return point.x + 12;
  }

  protected subsTooltipY(point: SubsWalletPoint): number {
    return Math.max(CHART_TOP, Math.min(point.walletY, point.subsY) - 60);
  }

  protected readonly spendingLinePath = computed(() => {
    const points = this.spendingPoints();
    if (!points.length) return '';
    return points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x},${point.y}`).join(' ');
  });

  protected readonly spendingAreaPath = computed(() => {
    const line = this.spendingLinePath();
    if (!line) return '';
    return `${line} L${CHART_RIGHT},${CHART_BOTTOM} L${CHART_LEFT},${CHART_BOTTOM} Z`;
  });

  protected readonly spendingMaxLabel = computed(() =>
    this.formatCurrency(Math.max(...this.spendingPoints().map((point) => point.total), 0)),
  );

  protected readonly heatmapYear = computed(() => {
    const wallet = this.selectedWallet();
    return wallet?.effectiveMonth ? this.parseMonth(wallet.effectiveMonth).getFullYear() : new Date().getFullYear();
  });

  protected readonly heatmapCells = computed<readonly HeatmapCell[]>(() => {
    const year = this.heatmapYear();
    const firstDay = new Date(Date.UTC(year, 0, 1));
    const gridStart = new Date(firstDay);
    gridStart.setUTCDate(firstDay.getUTCDate() - firstDay.getUTCDay());

    const totalsByDay = new Map<string, { count: number; total: number }>();
    for (const expense of this.allExpenses()) {
      const date = this.parseDate(expense.purchaseDate);
      if (!date || date.getUTCFullYear() !== year) continue;
      const key = this.dayKey(date);
      const current = totalsByDay.get(key) ?? { count: 0, total: 0 };
      totalsByDay.set(key, {
        count: current.count + 1,
        total: current.total + Number(expense.cost),
      });
    }

    const cells: HeatmapCell[] = [];
    for (let weekday = 0; weekday < 7; weekday++) {
      for (let week = 0; week < 53; week++) {
        const date = new Date(gridStart);
        date.setUTCDate(gridStart.getUTCDate() + week * 7 + weekday);
        const inYear = date.getUTCFullYear() === year;
        const activity = inYear ? totalsByDay.get(this.dayKey(date)) : null;
        const count = activity?.count ?? 0;
        cells.push({
          className: inYear ? heatmapLevel(count) : 'is-outside',
          label: inYear
            ? `${this.formatHeatmapDate(date)} · ${count} transaction${count === 1 ? '' : 's'} · ${this.formatCurrency(activity?.total ?? 0)}`
            : '',
        });
      }
    }

    return cells;
  });

  protected setChartMode(mode: ChartMode): void {
    this.chartMode.set(mode);
  }

  protected setChartPeriod(period: ChartPeriod): void {
    this.chartPeriod.set(period);
    this.expenseService.loadMine(period);
  }

  protected downloadExport(): void {
    this.expenseService
      .exportMine()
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
    a.download = 'expenses.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  protected showSpendingTooltip(point: SpendingPoint): void {
    this.hoveredSpendingPoint.set(point);
  }

  protected hideSpendingTooltip(): void {
    this.hoveredSpendingPoint.set(null);
  }

  protected tooltipX(point: SpendingPoint): number {
    if (point.x > CHART_WIDTH - 130) return point.x - 120;
    return point.x + 12;
  }

  protected tooltipY(point: SpendingPoint): number {
    return Math.max(CHART_TOP, point.y - 52);
  }

  // ── Hero computed values ──────────────────────────────────────────────────

  protected readonly committed = computed(() => {
    const wallet = this.selectedWallet();
    if (!wallet) return 0;
    return Math.max(wallet.budget - wallet.remaining, 0);
  });

  protected readonly lastMoveDate = computed(() => {
    const expenses = this.expenses();
    if (!expenses.length) return '—';
    const sorted = [...expenses].sort(
      (a, b) => new Date(b.purchaseDate).getTime() - new Date(a.purchaseDate).getTime(),
    );
    return new Intl.DateTimeFormat('en-US', { month: '2-digit', day: '2-digit', year: '2-digit', timeZone: 'UTC' }).format(
      new Date(`${sorted[0].purchaseDate}T00:00:00Z`),
    );
  });

  protected readonly bulletsCap = computed(() =>
    this.bullets().reduce((acc, b) => acc + Number(b.budget), 0),
  );

  protected readonly bulletsFree = computed(() =>
    this.bullets().reduce((acc, b) => acc + Number(b.remaining), 0),
  );

  protected readonly bulletsCount = computed(() => this.bullets().length);

  protected readonly bulletsSpentLabel = computed(() => {
    const spent = this.bulletsCap() - this.bulletsFree();
    if (spent <= 0) return 'nothing spent';
    const formatted = this.formatCurrency(spent);
    return `↓ ${formatted} spent`;
  });

  protected readonly openExpenses = computed(() =>
    this.expenses().reduce((acc, e) => acc + Number(e.remaining), 0),
  );

  protected readonly installmentsCycleTotal = computed(() => {
    const key = this.currentMonthKey();
    return this.installments()
      .filter((inst) => key >= inst.sourceEffectiveMonth && key <= inst.lastInstallmentDate)
      .reduce((acc, inst) => acc + Number(resolveEffectiveInstallmentValue(inst)), 0);
  });

  protected readonly installmentsActiveCount = computed(
    () =>
      this.installments().filter(
        (inst) =>
          this.currentMonthKey() >= inst.sourceEffectiveMonth &&
          this.currentMonthKey() <= inst.lastInstallmentDate,
      ).length,
  );

  /** The selected wallet's month; the browser's month only stands in while there is no wallet. */
  private readonly currentMonthKey = computed(() => {
    const walletMonth = this.selectedWallet()?.effectiveMonth;
    if (walletMonth) return walletMonth;

    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  protected readonly utilizationPct = computed(() => {
    const cap = this.bulletsCap();
    if (cap <= 0) return 0;
    const spent = cap - this.bulletsFree();
    return Math.round(Math.min((spent / cap) * 100, 100));
  });

  /** stroke-dasharray = 276; offset encodes the unused arc */
  protected readonly donutOffset = computed(() => {
    const pct = this.utilizationPct();
    return 276 - (276 * pct) / 100;
  });

  protected readonly donutLegend = computed<readonly DonutLegendItem[]>(() => {
    const cap = this.bulletsCap();
    const free = this.bulletsFree();
    const used = cap - free;
    return [
      {
        label: 'used',
        sublabel: `used · ${this.formatCurrency(used)}`,
        value: this.formatCurrency(used),
        color: '#d6a371',
      },
      {
        label: 'available',
        sublabel: 'untouched',
        value: this.formatCurrency(free),
        color: '#3a3128',
      },
    ];
  });

  protected readonly recentExpenses = computed<readonly RecentExpense[]>(() =>
    this.expenses()
      .slice()
      .sort((a, b) => new Date(b.purchaseDate).getTime() - new Date(a.purchaseDate).getTime())
      .slice(0, 5)
      .map((e) => ({
        id: e.id,
        name: e.name,
        purchaseDate: e.purchaseDate,
        cost: Number(e.cost),
        bulletLabel: '—',
        statusLabel: Number(e.remaining) <= 0 ? 'paid' : 'open',
      })),
  );

  // ── Page header computed values ───────────────────────────────────────────

  protected readonly currentCycle = computed(() => {
    const wallet = this.selectedWallet();
    return wallet?.effectiveMonth ?? new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date());
  });

  protected readonly headlineText = computed(() => {
    const wallet = this.selectedWallet();
    if (!wallet) return 'No wallet selected';
    if (wallet.budget <= 0) return 'A quiet month';
    const pct = Math.round(((wallet.budget - wallet.remaining) / wallet.budget) * 100);
    if (pct < 20) return 'A quiet month';
    if (pct < 50) return 'Building momentum';
    if (pct < 80) return 'Halfway through';
    return 'Almost there';
  });

  protected readonly summaryText = computed(() => {
    const pct = this.utilizationPct();
    const count = this.bulletsCount();
    const open = this.openExpenses();
    return `${pct}% of the cycle is committed. ${count} bullet(s) active${open <= 0 ? ', all expenses settled' : `, R$ ${open.toFixed(2)} in open expenses`}.`;
  });

  protected readonly daysLeft = computed(() => {
    const now = new Date();
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return endOfMonth.getDate() - now.getDate();
  });

  constructor() {
    this.subscriptionService.loadSubscriptions();
    this.expenseService.loadMine(this.chartPeriod());
    this.shareService.loadAll();

    effect(() => {
      const walletId = this.selectedWallet()?.id ?? null;
      this.bulletService.loadByWalletId(walletId);
      this.expenseService.loadByWalletId(walletId);
      this.installmentService.loadByWalletId(walletId);
    });
  }

  ngOnInit(): void {
    this.updateLastSync();
  }

  private updateLastSync(): void {
    this.lastSync.set('just now');
  }

  private lastNMonths(): readonly { readonly key: string; readonly label: string }[] {
    const months = Number(this.chartPeriod());
    const wallet = this.selectedWallet();
    const anchor = wallet?.effectiveMonth
      ? this.parseMonth(wallet.effectiveMonth)
      : new Date();
    const start = new Date(anchor.getFullYear(), anchor.getMonth() - (months - 1), 1);

    return Array.from({ length: months }, (_, index) => {
      const date = new Date(start.getFullYear(), start.getMonth() + index, 1);
      return {
        key: this.monthKey(date),
        label: new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(date),
      };
    });
  }

  private parseDate(value: string): Date | null {
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private parseMonth(value: string): Date {
    const [year, month] = value.split('-').map(Number);
    if (!year || !month) return new Date();
    return new Date(year, month - 1, 1);
  }

  private monthKey(date: Date): string {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  }

  private dayKey(date: Date): string {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  }

  private formatHeatmapDate(date: Date): string {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  }

  private formatCurrency(value: number): string {
    return formatBrl(value);
  }
}
