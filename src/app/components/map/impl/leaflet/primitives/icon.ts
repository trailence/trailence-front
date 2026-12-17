import { IconOptions, IconPrimitive } from '@trailence/components/map/primitives/icon';
import { Leaflet } from '../leaflet';
import { LeafletPrimitive } from './primitive';
import * as L from 'leaflet';
import { LeafletPrimitiveEvents } from './events';
import { MapPointerEvent } from '@trailence/components/map/map-events';
import { samePoint } from '@trailence/utils/geometry-utils';
import { DEG_TO_RAD, EarthPoint } from '@trailence/utils/latlng';

export class LeafletIcon extends IconPrimitive<Leaflet, LeafletIcon> implements LeafletPrimitive<IconOptions, LeafletIcon> {

  constructor(id: string, position: EarthPoint, options: IconOptions) {
    super(id, position, options, new LeafletPrimitiveEvents<IconOptions, LeafletIcon>(
      () => this,
      () => this.marker?.options?.interactive === true,
      () => {
        if (!this.marker) return;
        this.marker.options.interactive = true;
      },
    ));
  }

  public get leafletEvents(): LeafletPrimitiveEvents<IconOptions, LeafletIcon> { return this.events as LeafletPrimitiveEvents<IconOptions, LeafletIcon>; }

  private marker?: L.Marker;

  protected override addPrimitiveToMap(renderer: Leaflet): void {
    if (this.options.opacityOnMouseOver) this.addHoverListener();
    const additionalOptions: any = {};
    if (this.options.rotationWithMapDeg !== undefined) {
      additionalOptions.rotation = this.options.rotationWithMapDeg * DEG_TO_RAD;
      additionalOptions.rotateWithView = true;
    }
    this.marker = L.marker(
      this.position,
      {
        icon: this.buildIcon(),
        interactive: this.leafletEvents.isInteractive() || !!this.options.popup,
        opacity: this.options.opacity,
        ...additionalOptions,
      }
    );
    if (this.options.popup) {
      this.marker.bindPopup(this.options.popup.content, {className: this.options.popup.className});
    }
    this.marker.addTo(renderer.getLeafletMap()!);
  }

  private buildIcon() {
    if ('svg' in this.options.icon || 'svgString' in this.options.icon)
      return L.icon({
        iconUrl: this.buildIconUrl(this.options.icon),
        iconSize: [this.options.iconSize.x, this.options.iconSize.y],
        iconAnchor: this.buildAnchor(),
        className: this.options.className,
      });
    return L.divIcon({
      html: 'html' in this.options.icon ? this.options.icon.html : this.options.icon.htmlString,
      iconSize: [this.options.iconSize.x, this.options.iconSize.y],
      iconAnchor: this.buildAnchor(),
      className: this.options.className,
    });
  }

  private buildIconUrl(icon: {svg: SVGSVGElement} | {svgString: string}): string {
    return 'data:image/svg+xml;utf8,' + encodeURIComponent('svgString' in icon ? icon.svgString : icon.svg.outerHTML);
  }

  private buildAnchor(): [number, number] {
    switch (this.options.iconAnchor) {
      case 'center': return [this.options.iconSize.x / 2, this.options.iconSize.y / 2];
      case 'top-left': return [0, 0];
      case 'top-right': return [this.options.iconSize.x - 1, 0];
      case 'top-center': return [this.options.iconSize.x / 2, 0];
      case 'bottom-left': return [0, this.options.iconSize.y - 1];
      case 'bottom-right': return [this.options.iconSize.x - 1, this.options.iconSize.y - 1];
      case 'bottom-center': return [this.options.iconSize.x / 2, this.options.iconSize.y - 1];
      case 'right-center': return [0, this.options.iconSize.y / 2];
      case 'left-center': return [this.options.iconSize.x - 1, this.options.iconSize.y / 2];
    }
  }

  protected override removePrimitiveFromMap(): void {
    if (!this.marker) return;
    this.marker.remove();
    this.marker = undefined;
    this.hoverListener = undefined;
  }

  protected override applyNewPosition(): void {
    this.marker?.setLatLng(this.position);
  }

  protected override applyNewOptions(renderer: Leaflet, previous: IconOptions): void {
    if (!this.marker) return;

    if (this.options.icon !== previous.icon || !samePoint(this.options.iconSize, previous.iconSize) || this.options.iconAnchor !== previous.iconAnchor) {
      this.marker.setIcon(this.buildIcon());
    }
    if ((this.options.opacity ?? 1) !== (previous.opacity ?? 1)) {
      this.marker.setOpacity(this.options.opacity ?? 1);
    }

    if (this.options.opacityOnMouseOver === true) this.addHoverListener();
    else this.removeHoverListener();
  }


  private hoverListener?: (event: {primitive: LeafletIcon, pointerEvent: MapPointerEvent, hover: boolean}) => void;
  private addHoverListener(): void {
    if (this.hoverListener) return;
    let hover = false;
    let timeout: any = undefined;
    this.hoverListener = event => {
      if (!this.marker) return;
      const icon = (this.marker as any)._icon as HTMLImageElement;
      icon.style.transition = 'opacity 0.5s linear';
      const pos = (icon as any)._leaflet_pos as L.Point;
      if (event.hover) {
        const mouse = {x: event.pointerEvent.viewportPoint.x - pos.x, y: event.pointerEvent.viewportPoint.y - pos.y};
        if (mouse.x > -23 && mouse.x < 23 && mouse.y > -43 && mouse.y < 3) {
          if (hover || timeout) return;
          timeout = setTimeout(() => {
            timeout = undefined;
            hover = true;
            icon.style.opacity = '0.25';
          }, 10);
          return;
        }
      }
      if (timeout) {
        clearTimeout(timeout);
        timeout = undefined;
        return;
      }
      if (hover && !event.hover) {
        hover = false;
        icon.style.opacity = this.options.opacity ? '' + this.options.opacity : '';
      }
    };
    this.events.hover.addListener(this.hoverListener);
  }
  private removeHoverListener(): void {
    if (!this.hoverListener) return;
    this.events.hover.removeListener(this.hoverListener);
    this.hoverListener = undefined;
  }

  getLayer(): L.Layer | undefined {
    return this.marker;
  }
}
