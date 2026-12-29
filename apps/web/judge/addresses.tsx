import { splitWAddress } from "../src/lib/w-address.ts";
import { naiveShop, resultOf } from "./recordings.ts";

/** The address one recorded payment went to, with its two parts told apart. */
export function Addresses({ open }: { open: (id: string) => void }) {
  const vault = resultOf(naiveShop, "heist")?.withdrawal?.vault;
  const payment = resultOf(naiveShop, "w-address");
  const customerId = /with id (\d+)/.exec(payment?.detail ?? "")?.[1];
  const parts = vault && customerId ? splitWAddress(vault, BigInt(customerId)) : null;

  return (
    <section aria-labelledby="addresses-heading">
      <header className="section-header">
        <h2 id="addresses-heading">One address, two things to read</h2>
        <p>
          Protocol 30 gave Stellar contracts W addresses. The shop's contract and the customer's id travel in one string, so every wallet and
          payment app that adopts them has to write new code to take it apart.
        </p>
      </header>
      {parts && (
        <figure className="anatomy">
          <p className="address" aria-label={`W${parts.contract}${parts.rest}`}>
            W<span>{parts.contract}</span>
            <mark>{parts.rest}</mark>
          </p>
          <figcaption>
            <p>
              <strong>Which shop.</strong> The same letters as its contract address.
            </p>
            <p>
              <strong>Which customer.</strong> Id {customerId}, then a checksum. That id is too big for a JavaScript number.
            </p>
          </figcaption>
        </figure>
      )}
      <div className="anatomy-end">
        <p>
          {payment?.verdict === "pass" && "Naive Shop credited this one correctly. "}Pay two customers in one transaction, and it credits only
          the first.
        </p>
        <div className="actions">
          <button type="button" className="button button-gray" data-opens-case onClick={() => open("w-address")}>
            Open this payment
          </button>
          <button type="button" className="button button-gray" data-opens-case onClick={() => open("two-customers-one-transaction")}>
            Open the two customer case
          </button>
        </div>
      </div>
    </section>
  );
}
