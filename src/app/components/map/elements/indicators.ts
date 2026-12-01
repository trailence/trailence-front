import { EarthPoint } from '@trailence/utils/latlng';
import { MAP_SELECTION_INDICATORS_LAYER, MapElement } from '../map-element';
import { map, Observable, of } from 'rxjs';
import { MapRenderer } from '../impl/map-renderer';
import { MapPrimitive } from '../primitives/primitive';
import { HtmlMarkerPrimitive } from '../primitives/html-marker';

export interface Indicator {
  id: string;
  position: EarthPoint;
  html: HTMLElement;
}

export class MapIndicators extends MapElement<undefined> {

  constructor(
    id: string,
    public readonly indicators$: Observable<Indicator[]>,
    private readonly anchorPos: 'left' | 'right' | 'bottom' | 'top',
    private readonly opacity?: number,
  ) {
    super(id, {layer: MAP_SELECTION_INDICATORS_LAYER});
  }

  public override readonly fitBounds$ = of(undefined);

  protected override createPrimitives$(renderer: MapRenderer): Observable<{ primitive: MapPrimitive<any, MapRenderer, any>; eventBinding: undefined; }[]> {
    let primitives: {id: string, html: HTMLElement, primitive: HtmlMarkerPrimitive<any, any>}[] = [];
    return this.indicators$.pipe(
      map(indicators => {
        const newPrimitives: {id: string, html: HTMLElement, primitive: HtmlMarkerPrimitive<any, any>}[] = [];
        for (const indicator of indicators) {
          const index = primitives.findIndex(e => e.id === indicator.id && e.html === indicator.html);
          let p: HtmlMarkerPrimitive<any, any>;
          if (index >= 0) {
            p = primitives.splice(index, 1)[0].primitive;
            p.setPosition(indicator.position);
          } else {
            p = renderer.createHtmlMarker(this.id + '$' + indicator.id, indicator.position, {
              anchorPos: this.anchorPos,
              opacity: this.opacity,
              html: indicator.html,
            });
          }
          newPrimitives.push({id: indicator.id, html: indicator.html, primitive: p});
        }
        primitives = newPrimitives;
        return newPrimitives.map(p => ({primitive: p.primitive, eventBinding: undefined}));
      }),
    );
  }

}
