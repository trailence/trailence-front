import { MapRenderer } from '../impl/map-renderer';
import { MapPrimitiveBounds } from './primitive';

export interface SvgBoundsOptions {
  className?: string;
  svgOriginalSize: number;
  svgMinRenderSize: number;
}

export abstract class SvgBoundsPrimitive<R extends MapRenderer, P extends SvgBoundsPrimitive<R,P>> extends MapPrimitiveBounds<SvgBoundsOptions, R, P> {

}
