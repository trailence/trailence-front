import { BehaviorSubject, Observable, map, merge, skip } from 'rxjs';
import { PointDtoMapper } from './point-dto-mapper';
import { copyPoint, PointDescriptor, pointsAreEqual } from './point-descriptor';
import { WayPointDto } from './dto/way-point';
import { ObjectUtils } from '../utils/object-utils';
import { EarthPoint, samePosition } from '@trailence/utils/latlng';

export class WayPoint {

  private readonly _point: WayPointLocation;
  private readonly _name: BehaviorSubject<string>;
  private readonly _description: BehaviorSubject<string>;
  private readonly _nameTranslations: BehaviorSubject<{[lang: string]: string} | undefined>;
  private readonly _descriptionTranslations: BehaviorSubject<{[lang: string]: string} | undefined>;

  constructor(
    point: PointDescriptor,
    name: string,
    description: string,
    nameTranslations?: {[lang: string]: string},
    descriptionTranslations?: {[lang: string]: string},
  ) {
    this._point = new WayPointLocation(point);
    this._name = new BehaviorSubject<string>(name);
    this._description = new BehaviorSubject<string>(description);
    this._nameTranslations = new BehaviorSubject(nameTranslations ? {...nameTranslations} : undefined);
    this._descriptionTranslations = new BehaviorSubject(descriptionTranslations ? {...descriptionTranslations} : undefined);
  }

  public get point(): WayPointLocation { return this._point; }

  public get name(): string { return this._name.value; }
  public get name$(): Observable<string> { return this._name; }
  public set name(value: string) { if (this._name.value !== value) this._name.next(value); }

  public get description(): string { return this._description.value; }
  public get description$(): Observable<string> { return this._description; }
  public set description(value: string) { if (this._description.value !== value) this._description.next(value); }

  public get nameTranslations(): {[lang: string]: string} | undefined { return this._nameTranslations.value; }
  public get nameTranslations$(): Observable<{[lang: string]: string} | undefined> { return this._nameTranslations; }
  public set nameTranslations(value: {[lang: string]: string} | undefined) { if (!ObjectUtils.sameContent(this._nameTranslations.value, value, 1)) this._nameTranslations.next(value ? {...value} : undefined); }

  public get descriptionTranslations(): {[lang: string]: string} | undefined { return this._descriptionTranslations.value; }
  public get descriptionTranslations$(): Observable<{[lang: string]: string} | undefined> { return this._descriptionTranslations; }
  public set descriptionTranslations(value: {[lang: string]: string} | undefined) { if (!ObjectUtils.sameContent(this._descriptionTranslations.value, value, 1)) this._descriptionTranslations.next(value ? {...value} : undefined); }

  public get changes$(): Observable<string> {
    return merge(
      this.point.changes$,
      this.name$.pipe(skip(1), map(n => 'name changed to: ' + n)),
      this.description$.pipe(skip(1), map(n => 'description changed to: ' + n)),
      this.nameTranslations$.pipe(skip(1), map(() => 'name translations changed')),
      this.descriptionTranslations$.pipe(skip(1), map(() => 'description translations changed')),
    );
  }

  public toDto(): WayPointDto {
    const p = this._point.pos;
    return {
      l: PointDtoMapper.writeLatitudeValue(p.lat),
      n: PointDtoMapper.writeLongitudeValue(p.lng),
      e: this._point.ele === undefined ? undefined : PointDtoMapper.writeElevationValue(this._point.ele),
      t: this._point.time,
      na: this._name.value,
      de: this._description.value,
      nt: this._nameTranslations.value,
      dt: this._descriptionTranslations.value,
    }
  }

  public copy(): WayPoint {
    return new WayPoint(copyPoint(this.point), this.name, this.description, this.nameTranslations, this.descriptionTranslations);
  }

  public isEquals(other: WayPoint): boolean {
    return this._name.value === other._name.value &&
      this._description.value === other._description.value &&
      pointsAreEqual(this._point, other._point) &&
      ObjectUtils.sameContent(this._nameTranslations.value, other._nameTranslations.value, 1) &&
      ObjectUtils.sameContent(this._descriptionTranslations.value, other._descriptionTranslations.value, 1);
  }

}

export class WayPointLocation implements PointDescriptor {
  constructor(
    point: PointDescriptor,
  ) {
    this._pos = new BehaviorSubject(point.pos);
    this._ele = new BehaviorSubject(point.ele);
    this._time = new BehaviorSubject(point.time);
  }

  private readonly _pos: BehaviorSubject<EarthPoint>;
  private readonly _ele: BehaviorSubject<number | undefined>;
  private readonly _time: BehaviorSubject<number | undefined>;

  public get pos() { return this._pos.value; }
  public get ele() { return this._ele.value; }
  public get time() { return this._time.value; }
  public readonly posAccuracy = undefined;
  public readonly eleAccuracy = undefined;
  public readonly heading = undefined;
  public readonly speed = undefined;

  public set pos(value: EarthPoint) {
    if (!samePosition(value, this._pos.value)) this._pos.next(value);
  }
  public set ele(value: number | undefined) {
    if (value !== this._ele.value) this._ele.next(value);
  }
  public set time(value: number | undefined) {
    if (value !== this._time.value) this._time.next(value);
  }

  public get changes$(): Observable<string> {
    return merge(
      this._pos.pipe(skip(1), map(() => 'position changed')),
      this._ele.pipe(skip(1), map(() => 'elevation changed')),
      this._time.pipe(skip(1), map(() => 'time changed')),
    );
  }
}
