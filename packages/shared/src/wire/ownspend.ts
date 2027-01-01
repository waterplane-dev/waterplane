/** What the AI calls of the host's own features cost, by hour, feature and model. */

/** One hour of one feature on one model. Token kinds are disjoint. */
export interface OwnSpendRow {
  /** Epoch ms, the top of the hour. */
  t: number;
  /** The feature's key: `tabname`, `assess`, `plugin:<id>`, … (`ownFeatureLabel` names it). */
  f: string;
  /** The model id, as far as the call said. */
  m: string;
  calls: number;
  inTok: number;
  outTok: number;
  cacheRead: number;
  cacheWrite: number;
  /** List-price dollars of the calls that have a price. */
  usd: number;
  /** Calls whose model has no price: counted, not in `usd`. Absent = none. */
  unpriced?: number;
  /** Calls whose dollars were worked out from a token count that does not say what was cached. Absent = none. */
  est?: number;
}

/** Rides on `GET /api/tokenstats` as `own`; absent from a host that keeps none. */
export interface OwnSpendDoc {
  rows: OwnSpendRow[];
  /** When this desktop began to record each call as it ran; rows before it were read back from older records. */
  since: number;
  /** The one-time read of older conversation logs has not finished yet. Absent = it has. */
  filling?: boolean;
}
