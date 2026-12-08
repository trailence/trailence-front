import { EarthPoint } from '@trailence/utils/latlng';
import { MapRenderer } from '../impl/map-renderer';
import { IconOptions, IconPrimitive } from '../primitives/icon';
import { anchorArrivalBorderColor, anchorArrivalFillColor, anchorArrivalTextColor, anchorBreakBorderColor, anchorBreakTextColor, anchorDABorderColor, anchorDATextColor, anchorDepartureBorderColor, anchorDepartureFillColor, anchorDepartureTextColor, anchorSelectedPointBorderColor, anchorSelectedPointFillColor, anchorTextColor, createMapAchorSvgString } from './map-anchor-svg';
import { Color } from '@trailence/utils/color';

export const MAP_ANCHOR_RENDER_SIZE = 40;

export function createDAIcon(id: string, renderer: MapRenderer, position: EarthPoint, texts: any, borderColor: Color | undefined): IconPrimitive<MapRenderer, any> {
  return renderer.createIcon(id, position, getDAIconOptions(texts, borderColor));
}
export function getDAIconOptions(texts: any, borderColor: Color | undefined): IconOptions {
  return {
    icon: {svgString: createMapAchorSvgString(borderColor?.toString() ?? anchorDABorderColor, texts.way_points.DA, anchorDATextColor, anchorDepartureFillColor, anchorArrivalFillColor)},
    iconSize: {x: MAP_ANCHOR_RENDER_SIZE, y: MAP_ANCHOR_RENDER_SIZE},
    iconAnchor: 'bottom-center',
    opacityOnMouseOver: true,
    className: 'waypoint-departure-arrival',
  };
}

export function createDIcon(id: string, renderer: MapRenderer, position: EarthPoint, texts: any, borderColor: Color | undefined): IconPrimitive<MapRenderer, any> {
  return renderer.createIcon(id, position, getDIconOptions(texts, borderColor));
}
export function getDIconOptions(texts: any, borderColor: Color | undefined): IconOptions {
  return {
    icon: {svgString: createMapAchorSvgString(borderColor?.toString() ?? anchorDepartureBorderColor, texts.way_points.D, anchorDepartureTextColor, anchorDepartureFillColor)},
    iconSize: {x: MAP_ANCHOR_RENDER_SIZE, y: MAP_ANCHOR_RENDER_SIZE},
    iconAnchor: 'bottom-center',
    opacityOnMouseOver: true,
    className: 'waypoint-departure',
  };
}

export function createAIcon(id: string, renderer: MapRenderer, position: EarthPoint, texts: any, borderColor: Color | undefined): IconPrimitive<MapRenderer, any> {
  return renderer.createIcon(id, position, getAIconOptions(texts, borderColor));
}
export function getAIconOptions(texts: any, borderColor: Color | undefined): IconOptions {
  return {
    icon: {svgString: createMapAchorSvgString(borderColor?.toString() ?? anchorArrivalBorderColor, texts.way_points.A, anchorArrivalTextColor, anchorArrivalFillColor)},
    iconSize: {x: MAP_ANCHOR_RENDER_SIZE, y: MAP_ANCHOR_RENDER_SIZE},
    iconAnchor: 'bottom-center',
    opacityOnMouseOver: true,
    className: 'waypoint-arrival',
  };
}

export function createWPIcon(id: string, renderer: MapRenderer, position: EarthPoint, index: number, color: Color): IconPrimitive<MapRenderer, any> {
  return renderer.createIcon(id, position, getWPIconOptions(index, color));
}
export function getWPIconOptions(index: number, color: Color): IconOptions {
  return {
    icon: {svgString: createMapAchorSvgString(color.toString(), '' + index, anchorTextColor, color.copy().setAlpha(0.8).darker(48).toString())},
    iconSize: {x: MAP_ANCHOR_RENDER_SIZE, y: MAP_ANCHOR_RENDER_SIZE},
    iconAnchor: 'bottom-center',
    opacityOnMouseOver: true,
    className: 'waypoint-' + index,
  };
}

export function createBreakPointIcon(id: string, renderer: MapRenderer, position: EarthPoint, color: Color, text: string): IconPrimitive<MapRenderer, any> {
  return renderer.createIcon(id, position, getBreakPointIconOptions(color, text));
}
export function getBreakPointIconOptions(color: Color, text: string): IconOptions {
  return {
    icon: {svgString: createMapAchorSvgString(anchorBreakBorderColor, text, anchorBreakTextColor, color.toString())},
    iconSize: {x: MAP_ANCHOR_RENDER_SIZE, y: MAP_ANCHOR_RENDER_SIZE},
    iconAnchor: 'bottom-center',
    opacityOnMouseOver: true,
  };
}

export function createSelectedPointAnchorIcon(id: string, renderer: MapRenderer, position: EarthPoint): IconPrimitive<MapRenderer, any> {
  return renderer.createIcon(id, position, {
    icon: {svgString: createMapAchorSvgString(anchorSelectedPointBorderColor, undefined, undefined, anchorSelectedPointFillColor)},
    iconSize: {x: MAP_ANCHOR_RENDER_SIZE, y: MAP_ANCHOR_RENDER_SIZE},
    iconAnchor: 'bottom-center',
    opacityOnMouseOver: true,
  });
}
