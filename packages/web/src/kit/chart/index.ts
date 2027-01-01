/** The chart pieces the token screens share: geometry (`statsPlot`), the one token-composition strip
 *  and its validated palette, the measured-width hook and the one scrub hint (its words, and
 *  `ScrubHint`, those words as drawn: muted in the readout's slot). Re-exported by
 *  `kit/index.ts`. Core files import the module directly (`./kit/chart/TokenComposition`), never
 *  this barrel. */
export * from "./statsPlot.ts";
export { KindBar, CacheVerdict, SLOT, SERIES, MODEL_SLOT } from "./TokenComposition";
export { useBoxWidth } from "./useBoxWidth.ts";
export { TimeChart, TimeLabels, type TimeChartProps, type TimeSeries } from "./time/TimeChart";
export { LaneChart, type Lane, type LaneChartProps } from "./time/LaneChart";
export { ChartCard, ChartFoot, ChartLegend, EndDot, FadeFill, GridLabels, GridLines, paintId, RefMark, type LegendEntry, type YTick } from "./time/ChartParts";
export { useChartDrag } from "./time/useChartDrag.ts";
export { columnFrame, columnPath, seam, type ColumnFrame } from "./stats/splotFrame.ts";
export { HistoryNote, SpanBar, spanWords } from "./time/SpanBar";
export { useTimeView, useHistory, type TimeView } from "./time/useTimeView.ts";
export { stepPts, recordStart, statsOf } from "./time/steps.ts";
export { niceTop, pctTop, type Pt, type TimeSpan } from "./time/timeGeom.ts";
export { FEW, TIME_HINT, atText, clockText, fewWords, lengthText, measured, momentText, stretchWords } from "./time/timeWords.ts";
export { SCRUB_HINT } from "./chartWords.ts";
export { ScrubHint } from "./ScrubHint";
