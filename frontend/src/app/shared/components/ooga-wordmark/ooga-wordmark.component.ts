import { Component, ChangeDetectionStrategy, Input } from '@angular/core';

/**
 * The Ooga Booga Land wordmark: the island's nine-pixel banana and the name in Uncial Antiqua.
 * It is hidden unless the "ooga" theme is applied (see theme-ooga.scss), which hides the mempool logo in its place.
 */
@Component({
  selector: 'app-ooga-wordmark',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="ooga-wordmark" [class.small]="small" role="img" aria-label="Ooga Mempool">
      <svg class="ooga-banana" viewBox="0 0 9 9" shape-rendering="crispEdges" aria-hidden="true">
        <g fill="#211b14">
          <rect x="0" y="0" width="1" height="5"/><rect x="2" y="0" width="1" height="2"/><rect x="3" y="2" width="1" height="2"/>
          <rect x="4" y="4" width="1" height="1"/><rect x="1" y="5" width="1" height="2"/><rect x="5" y="5" width="1" height="1"/>
          <rect x="6" y="6" width="1" height="1"/><rect x="2" y="7" width="2" height="1"/><rect x="7" y="7" width="1" height="1"/>
          <rect x="4" y="8" width="4" height="1"/>
        </g>
        <g fill="#ffd84a">
          <rect x="1" y="2" width="2" height="2"/><rect x="1" y="4" width="3" height="1"/><rect x="2" y="5" width="3" height="1"/>
          <rect x="2" y="6" width="4" height="1"/><rect x="4" y="7" width="3" height="1"/>
        </g>
        <g fill="#789a3b"><rect x="1" y="0" width="1" height="2"/></g>
      </svg>
      <span class="ooga-name">Ooga <span class="ooga-name-rest">Mempool</span></span>
    </span>
  `,
})
export class OogaWordmarkComponent {
  @Input() small = false;
}
