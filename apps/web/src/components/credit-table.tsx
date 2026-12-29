import type { CustomerCredit } from "@paydrill/shared";
import { compareCredit, formatAmount, formatStroops, splitAtMismatch } from "../lib/amount.ts";

export function CreditTable({ credits, title }: { credits: CustomerCredit[]; title: string }) {
  return (
    <table className="credits">
      <caption className="visually-hidden">Expected and observed credit for: {title}</caption>
      <thead>
        <tr>
          <th scope="col">Customer</th>
          <th scope="col">Expected</th>
          <th scope="col">Observed</th>
        </tr>
      </thead>
      <tbody>
        {credits.map((credit) => (
          <CreditRow key={credit.customerId} credit={credit} />
        ))}
      </tbody>
    </table>
  );
}

function CreditRow({ credit: { customerId, expected, observed } }: { credit: CustomerCredit }) {
  const comparison = compareCredit(expected, observed);
  const expectedAmount = formatAmount(expected);
  const observedAmount = formatAmount(observed);
  const [same, different] = comparison.kind === "match" ? [observedAmount, ""] : splitAtMismatch(expectedAmount, observedAmount);

  return (
    <tr>
      <th scope="row">{customerId}</th>
      <td data-label="Expected">{expectedAmount}</td>
      <td data-label="Observed">
        <span>
          {same}
          {different && <mark>{different}</mark>}
        </span>
        {comparison.kind !== "match" && (
          <span className="difference">
            {comparison.kind === "unreadable" ? "Not a whole number of stroops" : `${formatStroops(comparison.byStroops)} ${comparison.kind}`}
          </span>
        )}
      </td>
    </tr>
  );
}
