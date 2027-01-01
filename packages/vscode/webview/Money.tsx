import { DOLLARS_WHY, DOLLARS_WHY_HEAD, PRICES_AS_OF } from "@waterplane/shared";

/** The standing framing under any dollar figure: a list-price counterfactual, with the date of the table. */
export function ListPrice() {
  return (
    <div className="empty ts-caveat list-price">
      List price, not your bill: what the same tokens would cost through the API, prices as of {PRICES_AS_OF}.
      <details className="hint-more">
        <summary>{DOLLARS_WHY_HEAD}</summary>
        <p>{DOLLARS_WHY}</p>
      </details>
    </div>
  );
}
