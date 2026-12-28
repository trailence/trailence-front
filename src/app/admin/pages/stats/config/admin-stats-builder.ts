import { GraphConfig, GraphProvider } from '@trailence/components/graph/graph-config';
import { AdminStatsAggregation, AdminStatsChronoType, AdminStatsConfig } from './admin-stats-config';
import { forkJoin, map, Observable } from 'rxjs';
import { Injector } from '@angular/core';
import { HttpService } from '@trailence/services/http/http.service';
import { environment } from '@env/environment';
import * as C from 'chart.js';
import { Color } from '@trailence/utils/color';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { StringUtils } from '@trailence/utils/string-utils';

C.Chart.register(C.LinearScale, C.LineController, C.CategoryScale, C.LineElement, C.PointElement, C.Tooltip, C.BarElement, C.BarController);

export class AdminStatsBuilder implements GraphProvider<AdminStatsConfig> {

  constructor(
    private readonly injector: Injector,
  ) {}

  buildGraphConfig(source: AdminStatsConfig, width: number, height: number, styles: CSSStyleDeclaration): Observable<GraphConfig | undefined> {
    const textColor = styles.getPropertyValue('--ion-text-color');
    const backgroundColor = styles.getPropertyValue('--ion-background-color');
    const secondaryColor = styles.getPropertyValue('--ion-color-secondary');
    const tertiaryColor = styles.getPropertyValue('--ion-color-tertiary');
    const xLabel = this.getXLabelProvider(source);
    const isChrono = (Object.values(AdminStatsChronoType) as any[]).includes(source.type);
    if (isChrono) {
      const requests: Observable<StatsChronoValueDto[]>[] = [];
      requests.push(this.injector.get(HttpService).get<StatsChronoValueDto[]>(environment.apiBaseUrl + '/admin/stats/v1?type=' + source.type + '&aggregation=' + source.aggregation));
      if (source.type.startsWith('nbActiveUsers'))
        requests.push(this.injector.get(HttpService).get<StatsChronoValueDto[]>(environment.apiBaseUrl + '/admin/stats/v1?type=nbInactiveUsers' + source.type.substring(13) + '&aggregation=' + source.aggregation));
      return forkJoin(requests)
      .pipe(
        map(stats => ({
          type: 'line',
          options: {
            backgroundColor: backgroundColor,
            color: textColor,
            responsive: false,
            normalized: true,
            elements: {
              point: {
                radius: 0,
              },
            },
            scales: {
              y: {
                beginAtZero: true,
                border: {
                  color: textColor,
                },
                ticks: {
                  color: textColor,
                },
                grid: {
                  color: Color.parse(textColor).setAlpha(0.33).toString()
                },
                stacked: stats.length > 1,
              },
              x: {
                type: 'linear',
                border: {
                  color: textColor,
                },
                ticks: {
                  color: textColor,
                  ...this.getTimeTicksConfig(source)
                },
              }
            },
            events: ['mousemove', 'mouseout', 'click', 'mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend'],
            interaction: {
              intersect: false,
              mode: 'nearest',
              axis: 'x',
            },
            plugins: {
              tooltip: {
                callbacks: {
                  title(tooltipItems) {
                    return xLabel(tooltipItems[0].parsed.x!);
                  },
                }
              }
            }
          },
          data: {
            datasets: stats.map((values, index) => ({
              data: this.buildData(source.aggregation, values),
              borderColor: index === 0 ? tertiaryColor : secondaryColor,
            })),
          },
          maxDataShown: undefined,
        }))
      );
    }
    return this.injector.get(HttpService).get<StatsNbValueDto>(environment.apiBaseUrl + '/admin/stats/v1/numbers?type=' + source.type).pipe(
      map(stats => ({
        type: 'bar',
        options: {
          backgroundColor: backgroundColor,
          color: textColor,
          responsive: false,
          normalized: true,
          scales: {
            y: {
              beginAtZero: true,
              min: 0,
              max: Math.max(...Object.values(stats)),
              border: {
                color: textColor,
              },
              ticks: {
                color: textColor,
                //stepSize: this.getStepSize(cfg, maxValue),
              },
              grid: {
                color: Color.parse(textColor).setAlpha(0.33).toString()
              }
            },
            x: {
              border: {
                color: textColor,
              },
              ticks: {
                color: textColor,
              },
            }
          },
          events: ['mousemove', 'mouseout', 'click', 'mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend'],
          interaction: {
            intersect: false,
            mode: 'nearest',
            axis: 'x',
          },
          plugins: {
            tooltip: {
              callbacks: {
                title(tooltipItems) {
                  return '' + Object.keys(stats)[tooltipItems[0].parsed.x!];
                },
              }
            }
          }
        },
        data: {
          labels: Object.keys(stats),
          datasets: [{
            data: Object.values(stats),
            backgroundColor: Color.parse(tertiaryColor).setAlpha(0.66).toString(),
            borderColor: tertiaryColor,
            borderWidth: 1,
            maxBarThickness: 200,
          }]
        },
        maxDataShown: 15,
      })),
    );
  }

  private buildData(aggregation: AdminStatsAggregation, stats: StatsChronoValueDto[]): C.Point[] {
    switch (aggregation) {
      case AdminStatsAggregation.DAY: return this.buildDailyData(stats);
      case AdminStatsAggregation.WEEK: return this.buildWeeklyData(stats);
      case AdminStatsAggregation.MONTH: return this.buildMonthlyData(stats);
      case AdminStatsAggregation.YEAR: return this.buildYearlyData(stats);
    }
  }

  private buildDailyData(stats: StatsChronoValueDto[]): C.Point[] {
    return stats.map(v => ({
      x: Math.floor(Date.UTC(v.year, v.month! - 1, v.day!) / (24 * 60 * 60 * 1000)),
      y: v.value,
    }));
  }

  private buildWeeklyData(stats: StatsChronoValueDto[]): C.Point[] {
    return stats.map(v => ({
      x: v.year * 52 + v.week! - 1,
      y: v.value,
    }));
  }

  private buildMonthlyData(stats: StatsChronoValueDto[]): C.Point[] {
    return stats.map(v => ({
      x: v.year * 12 + v.month! - 1,
      y: v.value,
    }));
  }

  private buildYearlyData(stats: StatsChronoValueDto[]): C.Point[] {
   return stats.map(v => ({
      x: v.year,
      y: v.value,
    }));
  }

  private getXLabelProvider(cfg: AdminStatsConfig): (value: number) => string {
    switch (cfg.aggregation) {
      case AdminStatsAggregation.DAY:
        return (value) => this.injector.get(I18nService).timestampToDateString((value as number) * 24 * 60 * 60 * 1000);
      case AdminStatsAggregation.MONTH:
        return (value) => {
          const year = Math.floor(value / 12);
          const month = value % 12;
          return year + '-' + StringUtils.padLeft('' + (month + 1), 2, '0');
        };
      case AdminStatsAggregation.WEEK:
        return (value) => {
          const year = Math.floor(value / 52);
          const week = value % 52;
          return year + ' W' + StringUtils.padLeft('' + (week + 1), 2, '0');
        };
      case AdminStatsAggregation.YEAR:
        return (value) => '' + value;
    }
  }

  private getTimeTicksConfig(cfg: AdminStatsConfig): Partial<C.TickOptions> {
    const xLabel = this.getXLabelProvider(cfg);
    const options: Partial<C.TickOptions> = {
      callback: (value) => xLabel(value as number),
    };
    switch (cfg.aggregation) { // NOSONAR
      case AdminStatsAggregation.YEAR:
        (options as any).stepSize = 1;
        break;
    }
    return options;
  }

}

interface StatsChronoValueDto {
  year: number;
  month: number | null | undefined;
  week: number | null | undefined;
  day: number | null | undefined;
  value: number;
}

type StatsNbValueDto = {[key: string]: number};
