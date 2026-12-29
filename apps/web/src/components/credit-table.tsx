import type { CustomerCredit } from "@paydrill/shared";
import { compareCredit, describeDifference, formatStroopCount, splitAtMismatch } from "../lib/amount.ts";

export function CreditTable({ credits, title }: { credits: CustomerCredit[]; title: string }) {
  return (
    <>
      <table className="credits">
        <caption className="visually-hidden">Intended and reported credit in stroops for: {title}</caption>
        <thead>
          <tr>
            <th scope="col">Customer</th>
            <th scope="col">Intended</th>
            <th scope="col">Reported</th>
            <th scope="col">Difference</th>
          </tr>
        </thead>
        <tbody>
          {credits.map((credit) => (
            <CreditRow key={credit.customerId} credit={credit} />
          ))}
        </tbody>
      </table>
      <p className="source">Reported credit comes from the target's own balance endpoint.</p>
    </>
  );
}

function CreditRow({ credit: { customerId, expected, observed } }: { credit: CustomerCredit }) {
  const isMatch = compareCredit(expected, observed).kind === "match";
  const intended = formatStroopCount(expected);
  const reported = formatStroopCount(observed);
  const [same, different] = isMatch ? [reported, ""] : splitAtMismatch(intended, reported);

  return (
    <tr>
      <th scope="row">{customerId}</th>
      <td data-label="Intended">{intended}</td>
      <td data-label="Reported">
        <span>
          {same}
          {different && <mark>{different}</mark>}
        </span>
      </td>
      <td data-label="Difference" className={isMatch ? undefined : "difference"}>
        {describeDifference(expected, observed)}
      </td>
    </tr>
  );
}
