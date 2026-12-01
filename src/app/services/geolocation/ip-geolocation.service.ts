import { Injectable } from '@angular/core';
import { EarthPoint } from '@trailence/utils/latlng';
import { HttpService } from '../http/http.service';
import { catchError, map, Observable, of } from 'rxjs';

@Injectable({providedIn: 'root'})
export class IpGeolocationService {

  constructor(
    private readonly http: HttpService,
  ) {}

  public getIpGeolocation(): Observable<EarthPoint | undefined> {
    return this.http.get<any>('https://free.freeipapi.com/api/json').pipe(
      map(response => {
        if (response && response['latitude'] && response['longitude'] && typeof response['latitude'] === 'number' && typeof response['longitude'] === 'number')
          return {lat: response['latitude'], lng: response['longitude']};
        return undefined;
      }),
      catchError(() => of(undefined)),
    );
  }

}
