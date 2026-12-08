import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, shareReplay } from 'rxjs/operators';
import { StorageService } from '@app/services/storage.service';
import { StateService } from '@app/services/state.service';
import { ApiService } from '@app/services/api.service';

/** Names of the consensus rules getdeploymentinfo reports. */
const RULE_NAMES: { [deployment: string]: string } = {
  bip34: 'BIP 34',
  bip66: 'strict DER (BIP 66)',
  bip65: 'CLTV (BIP 65)',
  csv: 'CSV (BIP 68, 112, 113)',
  segwit: 'SegWit',
  taproot: 'Taproot',
  p2mr: 'P2MR (BIP 360)',
};

interface ChainRules {
  rules: { name: string, height: number | null }[];
  p2mr: boolean;
  tripwire: { address: string, tripped: boolean } | null;
}

@Component({
  selector: 'app-testnet-alert',
  templateUrl: './testnet-alert.component.html',
  styleUrls: ['./testnet-alert.component.scss'],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestnetAlertComponent {
  // the rules the node enforces, under the notice that this is a test network
  rules$: Observable<ChainRules | null>;

  constructor(
    public storageService: StorageService,
    public stateService: StateService,
    private apiService: ApiService,
  ) {
    this.rules$ = this.apiService.getChainRules$().pipe(
      map(info => ({
        rules: info.deployments.map(d => ({ name: RULE_NAMES[d.name] || d.name, height: d.height })),
        p2mr: info.deployments.some(d => d.name === 'p2mr'),
        tripwire: info.p2mr?.tripwire || null,
      })),
      catchError(() => of(null)),
      shareReplay(1),
    );
  }

  dismissWarning(): void {
    this.storageService.setValue('hideWarning', 'hidden');
  }

}
