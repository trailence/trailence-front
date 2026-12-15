import * as C from 'chart.js';
import { Color } from '@trailence/utils/color';
import { gradeColors, gradeLegend } from '../grade-values';

const width = 20;
const height = 12;
const space = 1;

export class ElevationLegendPlugin implements C.Plugin<"line"> {

  id = 'trailence-elevation-legend';

  afterDraw(chart: C.Chart<'line', (number | C.Point | null)[], unknown>): void {
    let xAxis = chart.scales['x'];
    if (xAxis.width < 225) return;
    let ctx = chart.ctx;
    ctx.save();
    let x = xAxis.width > 270 ? xAxis.right : chart.canvas.clientWidth;
    for (let i = gradeColors.length -1; i >= 0; --i) {
      const bg = Color.parse(gradeColors[i]);
      ctx.fillStyle = gradeColors[i];
      ctx.fillRect(x - width, xAxis.bottom - height, width, height);
      if (bg.r + bg.g + bg.b < 120 * 3)
        ctx.fillStyle = '#FFFFFF';
      else
        ctx.fillStyle = '#000000';
      ctx.font = '500 7pt Arial,Arimo,Inter,sans-serif';
      const txtSize = ctx.measureText(gradeLegend[i]);
      ctx.fillText(gradeLegend[i], x - width + (width / 2 - txtSize.width / 2), xAxis.bottom - 3);
      x -= width + space;
    }
    ctx.restore();
  }

}
