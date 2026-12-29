import type { CustomerCredit } from "@paydrill/shared";
import type { CSSProperties } from "react";
import { barLengths, compareCredit, describeDifference, formatStroopCount } from "../lib/amount.ts";

/** Two bars that should be the same length: what a customer was owed, and what the target credited. */
export function CreditBars({ credits }: { credits: CustomerCredit[] }) {
  return (
    <div className="credits">
      {credits.map((credit, index) => (
        <CustomerBars key={index} credit={credit} name={credits.length > 1 ? `Customer ${index + 1}` : null} />
      ))}
    </div>
  );
}

function CustomerBars({ credit: { customerId, expected, observed }, name }: { credit: CustomerCredit; name: string | null }) {
  const [owed, credited] = barLengths(expected, observed);
  const isMatch = compareCredit(expected, observed).kind === "match";
  return (
    <section className="customer" data-match={isMatch} aria-label={name ?? "Customer"} data-customer={customerId}>
      {name && <h4>{name}</h4>}
      <dl>
        <Bar label="Owed" value={expected} length={owed} kind="owed" />
        <Bar label="Reported credit" value={observed} length={credited} kind="credited" />
        <div className="difference">
          <dt>Difference</dt>
          <dd>{describeDifference(expected, observed)}</dd>
        </div>
      </dl>
    </section>
  );
}

function Bar({ label, value, length, kind }: { label: string; value: string; length: number; kind: "owed" | "credited" }) {
  return (
    <div className="bar" data-kind={kind}>
      <dt>{label}</dt>
      <dd>{formatStroopCount(value)}</dd>
      <span className="track" aria-hidden>
        <span className="fill" style={{ "--length": length } as CSSProperties} />
      </span>
    </div>
  );
}
