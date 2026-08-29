/**
 * How many bars the chart loads.
 *
 * An overlay whose period exceeds this can never draw: sma/ema return all-null
 * when there are fewer bars than the period, so the chip renders with a colour
 * swatch beside it while nothing is on the chart and nothing says why. The form
 * bound and the fetch have to be the same number, so they are the same constant.
 */
export const CHART_BARS = 120;
