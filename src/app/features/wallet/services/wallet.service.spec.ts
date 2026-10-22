import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';

import { PreferencesService } from '@core/services/preferences.service';

import { CreateWalletRequest, Wallet } from '../models/wallet';
import { WalletService } from './wallet.service';

const baseWallet: Wallet = {
  id: 'wallet-1',
  description: 'Abril 2026',
  budget: 5000,
  remaining: 3200,
  startDate: '2026-04-01',
  closedDate: '2026-04-30',
  closed: true,
  effectiveMonth: '2026-04',
  state: 'PRODUCTION',
};

describe('WalletService', () => {
  let service: WalletService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(WalletService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify({ ignoreCancelled: true });
  });

  it('should emit an empty wallet array as the initial state', () => {
    let emittedWallets: readonly Wallet[] | undefined;

    service.wallets$.subscribe((wallets) => {
      emittedWallets = wallets;
    });

    expect(emittedWallets).toEqual([]);
  });

  it('should return all wallets via GET /api/wallets', () => {
    const wallets: Wallet[] = [
      {
        id: 'wallet-1',
        description: 'Abril 2026',
        budget: 5000,
        remaining: 3200,
        startDate: '2026-04-01',
        closedDate: null,
        closed: false,
        effectiveMonth: '2026-05',
        state: 'PRODUCTION',
      },
    ];

    service.findAll().subscribe((result) => expect(result).toEqual(wallets));

    const request = httpMock.expectOne('/api/wallets');
    expect(request.request.method).toBe('GET');
    request.flush(wallets);
  });

  it('should return a wallet by id via GET /api/wallets/:id', () => {
    const wallet: Wallet = {
      id: 'wallet-1',
      description: 'Abril 2026',
      budget: 5000,
      remaining: 3200,
      startDate: '2026-04-01',
      closedDate: null,
      closed: false,
        effectiveMonth: '2026-05',
        state: 'PRODUCTION',
    };

    service.findById(wallet.id).subscribe((result) => expect(result).toEqual(wallet));

    const request = httpMock.expectOne('/api/wallets/wallet-1');
    expect(request.request.method).toBe('GET');
    request.flush(wallet);
  });

  it('should create a wallet via POST /api/wallets', () => {
    const input: CreateWalletRequest = {
      description: 'Maio 2026',
      budget: 3000,
      startDate: '2026-05-01',
      closedDate: null,
      closed: false,
        effectiveMonth: '2026-05',
        state: 'PRODUCTION',
    };
    const wallet: Wallet = {
      id: 'wallet-2',
      description: 'Maio 2026',
      budget: input.budget,
      remaining: 3000,
      startDate: input.startDate,
      closedDate: input.closedDate,
      closed: input.closed,
      effectiveMonth: input.effectiveMonth,
      state: input.state,
    };

    service.create(input).subscribe((result) => expect(result).toEqual(wallet));

    const request = httpMock.expectOne('/api/wallets');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(input);
    request.flush(wallet);
  });

  it('should only send one POST when the same create observable has multiple subscribers', () => {
    const input: CreateWalletRequest = {
      description: 'Maio 2026',
      budget: 3000,
      startDate: '2026-05-01',
      closedDate: null,
      closed: false,
        effectiveMonth: '2026-05',
        state: 'PRODUCTION',
    };
    const wallet: Wallet = {
      id: 'wallet-2',
      description: 'Maio 2026',
      budget: input.budget,
      remaining: 3000,
      startDate: input.startDate,
      closedDate: input.closedDate,
      closed: input.closed,
      effectiveMonth: input.effectiveMonth,
      state: input.state,
    };
    const createdWallets: Wallet[] = [];

    const created$ = service.create(input);
    created$.subscribe((result) => createdWallets.push(result));
    created$.subscribe((result) => createdWallets.push(result));

    const requests = httpMock.match('/api/wallets');
    expect(requests).toHaveLength(1);
    expect(requests[0].request.method).toBe('POST');
    requests[0].flush(wallet);

    expect(createdWallets).toEqual([wallet, wallet]);
  });

  it('should propagate HTTP errors', () => {
    service.findAll().subscribe({
      next: () => expect.fail('Expected request to fail'),
      error: (error: unknown) => expect(error).toBeTruthy(),
    });

    const request = httpMock.expectOne('/api/wallets');
    request.flush({ message: 'Internal server error' }, { status: 500, statusText: 'Server Error' });
  });

  it('should populate wallets$ with loadWallets API response', () => {
    const wallets: Wallet[] = [
      {
        id: 'wallet-1',
        description: 'Abril 2026',
        budget: 5000,
        remaining: 3200,
        startDate: '2026-04-01',
        closedDate: null,
        closed: false,
        effectiveMonth: '2026-05',
        state: 'PRODUCTION',
      },
    ];
    const emittedWallets: (readonly Wallet[])[] = [];

    service.wallets$.subscribe((value) => emittedWallets.push(value));
    service.loadWallets();

    const request = httpMock.expectOne('/api/wallets');
    expect(request.request.method).toBe('GET');
    request.flush(wallets);

    expect(emittedWallets.at(-1)).toEqual(wallets);
  });

  it('should set loading$ while loadWallets is pending and unset it when finished', () => {
    const loadingStates: boolean[] = [];

    service.loading$.subscribe((value) => loadingStates.push(value));
    service.loadWallets();

    expect(loadingStates).toEqual([false, true]);

    const request = httpMock.expectOne('/api/wallets');
    request.flush([]);

    expect(loadingStates).toEqual([false, true, false]);
  });

  it('should cancel stale loadWallets requests and keep the latest response', () => {
    const staleWallet: Wallet = {
      id: 'wallet-1',
      description: 'Abril 2026',
      budget: 5000,
      remaining: 3200,
      startDate: '2026-04-01',
      closedDate: null,
      closed: false,
        effectiveMonth: '2026-05',
        state: 'PRODUCTION',
    };
    const latestWallet: Wallet = {
      id: 'wallet-2',
      description: 'Maio 2026',
      budget: 3000,
      remaining: 3000,
      startDate: '2026-05-01',
      closedDate: null,
      closed: false,
        effectiveMonth: '2026-05',
        state: 'PRODUCTION',
    };
    const emittedWallets: (readonly Wallet[])[] = [];

    service.wallets$.subscribe((value) => emittedWallets.push(value));
    service.loadWallets();
    service.loadWallets();

    const requests = httpMock.match('/api/wallets');
    expect(requests).toHaveLength(2);
    expect(requests[0].cancelled).toBe(true);

    requests[1].flush([latestWallet]);

    expect(emittedWallets.at(-1)).toEqual([latestWallet]);
    expect(emittedWallets.at(-1)).not.toEqual([staleWallet]);
  });

  it('should set error$ when loadWallets fails', () => {
    const errors: (string | null)[] = [];

    service.error$.subscribe((value) => errors.push(value));
    service.loadWallets();

    const request = httpMock.expectOne('/api/wallets');
    request.flush({ message: 'Internal server error' }, { status: 500, statusText: 'Server Error' });

    expect(errors.at(-1)).toBe('Não foi possível carregar as wallets.');
  });

  it('should populate selectedWallet$ with selectWallet API response', () => {
    const wallet: Wallet = {
      id: 'wallet-1',
      description: 'Abril 2026',
      budget: 5000,
      remaining: 3200,
      startDate: '2026-04-01',
      closedDate: null,
      closed: false,
        effectiveMonth: '2026-05',
        state: 'PRODUCTION',
    };
    const walletDetails: Wallet = {
      ...wallet,
      remaining: 3000,
    };
    const selectedWallets: (Wallet | null)[] = [];

    service.selectedWallet$.subscribe((value) => selectedWallets.push(value));
    service.selectWallet(wallet);

    const request = httpMock.expectOne('/api/wallets/wallet-1');
    expect(request.request.method).toBe('GET');
    request.flush(walletDetails);

    expect(selectedWallets.at(-1)).toEqual(walletDetails);
  });

  it('should cancel stale selectWallet requests and keep the latest selection', () => {
    const firstWallet: Wallet = {
      id: 'wallet-1',
      description: 'Abril 2026',
      budget: 5000,
      remaining: 3200,
      startDate: '2026-04-01',
      closedDate: null,
      closed: false,
        effectiveMonth: '2026-05',
        state: 'PRODUCTION',
    };
    const secondWallet: Wallet = {
      id: 'wallet-2',
      description: 'Maio 2026',
      budget: 3000,
      remaining: 3000,
      startDate: '2026-05-01',
      closedDate: null,
      closed: false,
        effectiveMonth: '2026-05',
        state: 'PRODUCTION',
    };
    const secondWalletDetails: Wallet = {
      ...secondWallet,
      remaining: 2500,
    };
    const selectedWallets: (Wallet | null)[] = [];

    service.selectedWallet$.subscribe((value) => selectedWallets.push(value));
    service.selectWallet(firstWallet);
    const firstRequest = httpMock.expectOne('/api/wallets/wallet-1');

    service.selectWallet(secondWallet);
    const secondRequest = httpMock.expectOne('/api/wallets/wallet-2');

    expect(firstRequest.cancelled).toBe(true);
    secondRequest.flush(secondWalletDetails);

    expect(selectedWallets.at(-1)).toEqual(secondWalletDetails);
  });

  it('should add created wallet to the beginning of wallets$', () => {
    const currentWallet: Wallet = {
      id: 'wallet-1',
      description: 'Abril 2026',
      budget: 5000,
      remaining: 3200,
      startDate: '2026-04-01',
      closedDate: null,
      closed: false,
        effectiveMonth: '2026-05',
        state: 'PRODUCTION',
    };
    const createdWallet: Wallet = {
      id: 'wallet-2',
      description: 'Maio 2026',
      budget: 3000,
      remaining: 3000,
      startDate: '2026-05-01',
      closedDate: null,
      closed: false,
        effectiveMonth: '2026-05',
        state: 'PRODUCTION',
    };
    const input: CreateWalletRequest = {
      description: createdWallet.description,
      budget: createdWallet.budget,
      startDate: createdWallet.startDate,
      closedDate: createdWallet.closedDate,
      closed: createdWallet.closed,
      effectiveMonth: createdWallet.effectiveMonth,
      state: createdWallet.state,
    };
    const emittedWallets: (readonly Wallet[])[] = [];

    service.wallets$.subscribe((value) => emittedWallets.push(value));
    service.loadWallets();
    httpMock.expectOne('/api/wallets').flush([currentWallet]);

    service.create(input).subscribe();
    const request = httpMock.expectOne('/api/wallets');
    request.flush(createdWallet);

    expect(emittedWallets.at(-1)).toEqual([createdWallet, currentWallet]);
  });

  it('should send wallet to review via PATCH /api/wallets/:id', () => {
    const wallet: Wallet = {
      id: 'wallet-1',
      description: 'Abril 2026',
      budget: 5000,
      remaining: 3200,
      startDate: '2026-04-01',
      closedDate: '2026-04-30T00:00:00.000Z',
      closed: true,
      effectiveMonth: '2026-04',
      state: 'REVIEW',
    };

    service
      .patch(wallet.id, { state: 'REVIEW', closed: true, closedDate: wallet.closedDate })
      .subscribe((result) => expect(result).toEqual(wallet));

    const request = httpMock.expectOne('/api/wallets/wallet-1');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({
      state: 'REVIEW',
      closed: true,
      closedDate: wallet.closedDate,
    });
    request.flush(wallet);
  });

  it('should set error$ when patch fails', () => {
    const errors: (string | null)[] = [];

    service.error$.subscribe((value) => errors.push(value));
    service.patch('wallet-1', { state: 'REVIEW', closed: true, closedDate: '2026-04-30' }).subscribe({
      error: () => undefined,
    });

    const request = httpMock.expectOne('/api/wallets/wallet-1');
    request.flush({ message: 'Internal server error' }, { status: 500, statusText: 'Server Error' });

    expect(errors.at(-1)).toBe('Não foi possível atualizar a wallet.');
  });

  it.each(['REVIEW', 'COMPLETED'] as const)('should advance a wallet to %s with a state-only PATCH', (target) => {
    const updated: Wallet = { ...baseWallet, state: target };

    service
      .advancePhase(baseWallet.id, { target, request: { state: target } })
      .subscribe((result) => expect(result).toEqual(updated));

    const request = httpMock.expectOne('/api/wallets/wallet-1');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ state: target });
    request.flush(updated);
  });

  it.each([
    ['REVIEW', 'Não foi possível mover a wallet para revisão.'],
    ['COMPLETED', 'Não foi possível concluir a wallet.'],
  ] as const)('should set error$ when advancing to %s fails', (target, message) => {
    const errors: (string | null)[] = [];

    service.error$.subscribe((value) => errors.push(value));
    service
      .advancePhase('wallet-1', { target, request: { state: target } })
      .subscribe({ error: () => undefined });

    const request = httpMock.expectOne('/api/wallets/wallet-1');
    request.flush({ detail: 'x' }, { status: 422, statusText: 'Unprocessable Entity' });

    expect(errors.at(-1)).toBe(message);
  });

  describe('applyUpdatedWallet', () => {
    const other: Wallet = { ...baseWallet, id: 'wallet-2', description: 'Maio 2026' };
    const advanced: Wallet = { ...baseWallet, state: 'REVIEW' };

    function seed(wallets: Wallet[], selected: Wallet | null): void {
      (service as unknown as { walletsSubject: BehaviorSubject<readonly Wallet[]> }).walletsSubject.next(wallets);
      (service as unknown as { selectedWalletSubject: BehaviorSubject<Wallet | null> }).selectedWalletSubject.next(selected);
    }

    function snapshot(): { wallets: readonly Wallet[]; selected: Wallet | null } {
      let wallets: readonly Wallet[] = [];
      let selected: Wallet | null = null;
      service.wallets$.subscribe((value) => (wallets = value)).unsubscribe();
      service.selectedWallet$.subscribe((value) => (selected = value)).unsubscribe();
      return { wallets, selected };
    }

    it('replaces the wallet by id and preserves the list order', () => {
      seed([other, baseWallet], null);

      service.applyUpdatedWallet(advanced);

      expect(snapshot().wallets).toEqual([other, advanced]);
    });

    it('updates the selection when the selected wallet is the updated one', () => {
      seed([baseWallet, other], baseWallet);

      service.applyUpdatedWallet(advanced);

      expect(snapshot().selected).toEqual(advanced);
    });

    it('leaves the selection untouched when another wallet is selected', () => {
      seed([baseWallet, other], other);

      service.applyUpdatedWallet(advanced);

      expect(snapshot().selected).toBe(other);
    });

    it('keeps a non-favorite selected wallet selected (does not re-run the favorite sync)', () => {
      TestBed.inject(PreferencesService).favoriteWalletId.set(other.id);
      seed([baseWallet, other], baseWallet);

      service.applyUpdatedWallet(advanced);

      expect(snapshot().selected?.id).toBe(baseWallet.id);
    });
  });

  it('should promote a wallet to production via PATCH /api/wallets/:id', () => {
    const wallet: Wallet = {
      id: 'wallet-1',
      description: 'Abril 2026',
      budget: 5000,
      remaining: 3200,
      startDate: '2026-04-01',
      closedDate: null,
      closed: false,
      effectiveMonth: '2026-04',
      state: 'PRODUCTION',
    };

    service.promoteToProduction(wallet.id).subscribe((result) => expect(result).toEqual(wallet));

    const request = httpMock.expectOne('/api/wallets/wallet-1');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ state: 'PRODUCTION' });
    request.flush(wallet);
  });

  it('should set error$ when promoteToProduction fails', () => {
    const errors: (string | null)[] = [];

    service.error$.subscribe((value) => errors.push(value));
    service.promoteToProduction('wallet-1').subscribe({ error: () => undefined });

    const request = httpMock.expectOne('/api/wallets/wallet-1');
    request.flush({ message: 'Internal server error' }, { status: 500, statusText: 'Server Error' });

    expect(errors.at(-1)).toBe('Não foi possível mover a wallet para produção.');
  });
});
