import { GraphPointReference } from '../trail-graph/graph-events';
import { TrailGraphComponent } from '../trail-graph/trail-graph.component';
import { PointReference } from '@trailence/model/point-reference';
import { distance, EarthPoint } from '@trailence/utils/latlng';
import { MapCursors } from '../map/elements/map-cursors';
import { MapPointerEvent } from '../map/map-events';

export class TrailHoverCursor {

  constructor(
    private readonly getGraph: () => TrailGraphComponent | undefined,
  ) {}

  private _hoverCursor: {pos: EarthPoint}[] = [];

  public mapCursors = new MapCursors('hover-cursors');

  private resetHover(): void {
    this.mapCursors.removeAll();
    this._hoverCursor = [];
  }

  mouseOverPointOnMap(event?: PointReference): void {
    this.resetHover();
    this.getGraph()?.hideCursor();
    if (event) {
      const pos = event.point.pos;
      if (pos) {
        this.mapCursors.addCursor(pos);
        this.getGraph()?.showCursorForPosition(pos.lat, pos.lng);
        this._hoverCursor.push({pos});
      }
    }
  }

  mouseMoveOnMap(event: MapPointerEvent): void {
    let minDistance = 10000;
    for (const cusrsor of this._hoverCursor) {
      const d = distance(cusrsor.pos, event.geographicPoint);
      minDistance = Math.min(d, minDistance);
    }
    if (minDistance > 15) this.mouseOverPointOnMap();
  }

  graphPointHover(references: GraphPointReference[]): void {
    this.resetHover();
    for (const pt of references) {
      const pos = pt.pos;
      this._hoverCursor.push({pos});
      this.mapCursors.addCursor(pos);
    };
  }

  pointSelected(point: PointReference): void {
    this.resetHover();
    this.mapCursors.addCursor(point.point.pos);
    this._hoverCursor.push({pos: point.point.pos});
    this.getGraph()?.showCursorForPosition(point.point.pos.lat, point.point.pos.lng);
  }

}
