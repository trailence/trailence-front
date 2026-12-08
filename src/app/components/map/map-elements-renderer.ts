import { BehaviorSubject, combineLatest, filter, map, Observable, Subscription, switchMap, tap } from 'rxjs';
import { AnyMapElement, MAP_ELEMENT_LAYERS, MapElementPosition, MapElementsLayer } from './map-element';
import { Injector, NgZone } from '@angular/core';
import { MapRenderer } from './impl/map-renderer';
import { debounceTimeExtended } from '@trailence/utils/rxjs/debounce-time-extended';
import { MapPrimitive } from './primitives/primitive';
import { collectionCache } from '@trailence/utils/rxjs/collection-cache';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('map-elements-renderer');

interface MapElementsSource {
  id: string;
  elements$: Observable<AnyMapElement[]>;
}

export class MapElementsRenderer {

  constructor(
    injector: Injector,
    map$: Observable<MapRenderer | undefined>,
  ) {
    this.subscription = injector.get(NgZone).runOutsideAngular(() =>
      map$.pipe(
        filter(renderer => !!renderer),
        tap(() => this.rendererChanged()),
        switchMap(renderer =>
          collectionCache(this.sources$, source =>
            collectionCache(source.elements$, element =>
              combineLatest([
                element.getPositionOnMap$(),
                element.getPrimitives$(renderer)
              ]).pipe(
                map(([position, primitives]) => ({element, position, primitives})),
              )
            )
          ).pipe(
            map(primitives => ({renderer, primitives: primitives.flat()})),
          )
        ),
        debounceTimeExtended(0, 10, 100, (p, n) => p.renderer !== n.renderer),
      ).subscribe(r => this.render(r.renderer, r.primitives))
    );
  }

  public get elements$(): Observable<AnyMapElement[]> { return this._currentElements$; }

  private readonly subscription: Subscription;

  public destroy(): void {
    this.subscription.unsubscribe();
    for (const element of this._currentElements$.value) element.destroy();
    this._currentElements$.next([]);
  }

  private readonly sources$ = new BehaviorSubject<MapElementsSource[]>([]);

  public setSource(source: MapElementsSource): Observable<AnyMapElement[]> | undefined {
    const sources = this.sources$.value;
    const index = sources.findIndex(s => s.id === source.id);
    const previous = index >= 0 ? sources.splice(index, 1)[0] : undefined;
    sources.push(source);
    this.sources$.next(sources);
    return previous?.elements$;
  }

  public removeSource(id: string): Observable<AnyMapElement[]> | undefined {
    const sources = this.sources$.value;
    const index = sources.findIndex(s => s.id === id);
    if (index < 0) return undefined;
    const previous = sources.splice(index, 1)[0];
    this.sources$.next(sources);
    return previous.elements$;
  }

  private _currentPrimitives: MapPrimitive<any, any, any>[] = [];
  private readonly _currentElements$ = new BehaviorSubject<AnyMapElement[]>([]);
  private render(renderer: MapRenderer, elements: {element: AnyMapElement, position: MapElementPosition, primitives: MapPrimitive<any, any, any>[]}[]): void {
    const sortedElements = sortMapElements(elements, MAP_ELEMENT_LAYERS);

    const primitives = sortedElements.flatMap(e => elements.find(re => re.element === e)!.primitives);
    const primitivesPresent: MapPrimitive<any, any, any>[] = [];
    for (const currentPrimitive of this._currentPrimitives) {
      if (primitives.includes(currentPrimitive)) {
        primitivesPresent.push(currentPrimitive);
      } else {
        try { renderer.remove(currentPrimitive); }
        catch (e) {
          logger.error('error removing primitive', currentPrimitive, e);
        }
      }
    }
    let index = 1;
    for (const primitive of primitives) {
      try {
        if (!primitivesPresent.includes(primitive)) {
          renderer.add(primitive);
        }
        renderer.bringToFront(primitive, index++);
      } catch (e) {
        logger.error('error rendering primitive', primitive, e);
      }
    }
    const newElements = elements.map(e => e.element);
    for (const element of this._currentElements$.value)
      if (!newElements.includes(element))
        element.destroy();
    this._currentPrimitives = primitives;
    this._currentElements$.next(newElements);
  }

  private rendererChanged(): void {
    this._currentPrimitives = [];
  }

}

function sortMapElements( // NOSONAR
  elements: { element: AnyMapElement; position: MapElementPosition }[],
  layers: MapElementsLayer[],
): AnyMapElement[] {
  type Entry = (typeof elements)[number];

  interface LayerGroup {
    zIndex: number;
    firstIndex: number;
    entries: Entry[];
  }

  // Resolve layer names in O(1).
  const zIndexByLayer = new Map<string, number>();
  for (const layer of layers) {
    zIndexByLayer.set(layer.name, layer.zIndex);
  }

  // Group elements by layer, preserving their original order.
  const groupsByLayer = new Map<string, LayerGroup>();

  for (let i = 0; i < elements.length; i++) {
    const entry = elements[i];
    const { layer } = entry.position;
    const zIndex = zIndexByLayer.get(layer);

    if (zIndex === undefined) {
      throw new Error(`Unknown layer: ${layer}`);
    }

    let group = groupsByLayer.get(layer);

    if (!group) {
      group = {
        zIndex,
        firstIndex: i,
        entries: [],
      };
      groupsByLayer.set(layer, group);
    }

    group.entries.push(entry);
  }

  // Lower zIndex must always be behind higher zIndex.
  const groups = [...groupsByLayer.values()];
  groups.sort(
    (a, b) => a.zIndex - b.zIndex || a.firstIndex - b.firstIndex,
  );

  const result: AnyMapElement[] = [];

  for (const group of groups) {
    const entries = group.entries;
    const n = entries.length;

    // Map IDs to local indices within this layer.
    const indexById = new Map<string, number>();

    for (let i = 0; i < n; i++) {
      indexById.set(entries[i].element.id, i);
    }

    // Directed edge u -> v means u must be behind v.
    const edges: number[][] = Array.from(
      { length: n },
      () => [],
    );
    const indegree = new Int32Array(n);

    const addEdge = (from: number, to: number): void => {
      if (from === to) return;

      edges[from].push(to);
      indegree[to]++;
    };

    for (let i = 0; i < n; i++) {
      const position = entries[i].position;

      if (position.behindId !== undefined) {
        const target = indexById.get(position.behindId);

        if (target !== undefined) {
          addEdge(i, target);
        }
      }

      if (position.inFrontOfId !== undefined) {
        const target = indexById.get(position.inFrontOfId);

        if (target !== undefined) {
          addEdge(target, i);
        }
      }
    }

    // Maintain remaining nodes in original order using a linked list.
    // This lets us break cycles deterministically in O(1) per fallback.
    const prev = new Int32Array(n);
    const next = new Int32Array(n);
    const removed = new Uint8Array(n);

    for (let i = 0; i < n; i++) {
      prev[i] = i - 1;
      next[i] = i + 1 < n ? i + 1 : -1;
    }

    let head = n > 0 ? 0 : -1;

    const remove = (i: number): void => {
      removed[i] = 1;

      if (prev[i] !== -1) {
        next[prev[i]] = next[i];
      } else {
        head = next[i];
      }

      if (next[i] !== -1) {
        prev[next[i]] = prev[i];
      }
    };

    // Kahn's topological sort, using a queue instead of Array.shift().
    const queue: number[] = [];
    let queueHead = 0;

    for (let i = 0; i < n; i++) {
      if (indegree[i] === 0) {
        queue.push(i);
      }
    }

    let processed = 0;

    while (processed < n) {
      let current: number;

      if (queueHead < queue.length) {
        current = queue[queueHead++];
      } else {
        // A cycle remains. No ordering can satisfy all its constraints.
        // Pick the earliest remaining element as a deterministic fallback.
        current = head;
      }

      remove(current);
      result.push(entries[current].element);
      processed++;

      for (const target of edges[current]) {
        if (removed[target]) continue;

        indegree[target]--;

        if (indegree[target] === 0) {
          queue.push(target);
        }
      }
    }
  }

  return result;
}
