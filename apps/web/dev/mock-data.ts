import type { CustomerCredit, ScenarioInfo, ScenarioResult, Verdict } from "@paydrill/shared";

interface MockOutcome {
  verdict: Verdict;
  credits: CustomerCredit[];
  detail: string;
}

interface MockScenario extends ScenarioInfo {
  payments: number;
  careful: MockOutcome;
  /** What the careless target does, when it differs from the careful one. */
  careless?: MockOutcome;
}

const credit = (customerId: string, expected: string, observed = expected): CustomerCredit => ({ customerId, expected, observed });
const pass = (detail: string, ...credits: CustomerCredit[]): MockOutcome => ({ verdict: "pass", credits, detail });
const fail = (detail: string, ...credits: CustomerCredit[]): MockOutcome => ({ verdict: "fail", credits, detail });

export const mockScenarios: MockScenario[] = [
  {
    id: "w-exact",
    title: "Exact payment to a W address",
    why: "This is the everyday deposit. If it fails, no customer using a W address gets their money.",
    payments: 1,
    careful: pass("The customer was credited the exact amount.", credit("mock-ada", "100000000")),
  },
  {
    id: "w-large-id",
    title: "W address with an id above 2^53",
    why: "JavaScript numbers round large ids, so the money can land in a neighbouring customer's account.",
    payments: 1,
    careful: pass(
      "The right customer was credited and the neighbouring id stayed at zero.",
      credit("mock-9007199254740993", "250000000"),
      credit("mock-9007199254740992", "0"),
    ),
    careless: fail(
      "The id was rounded, so the neighbouring customer got the money.",
      credit("mock-9007199254740993", "250000000", "0"),
      credit("mock-9007199254740992", "0", "250000000"),
    ),
  },
  {
    id: "w-batch",
    title: "Two customers paid in one transaction",
    why: "A system that reads one payment per transaction loses the second customer's deposit.",
    payments: 1,
    careful: pass("Both customers were credited.", credit("mock-ada", "30000000"), credit("mock-grace", "45000000")),
    careless: fail(
      "Only the first payment in the transaction was read.",
      credit("mock-ada", "30000000"),
      credit("mock-grace", "45000000", "0"),
    ),
  },
  {
    id: "m-classic",
    title: "M address on a classic account",
    why: "Many wallets still send to M addresses, so support for W must not break them.",
    payments: 0,
    careful: { verdict: "skipped", credits: [], detail: "The target didn't give out an M address." },
  },
  {
    id: "g-memo",
    title: "G address with a memo id",
    why: "Older wallets rely on the memo. If it is ignored, the deposit has no owner.",
    payments: 1,
    careful: pass("The memo led to the right customer.", credit("mock-grace", "70000000")),
  },
  {
    id: "contract-no-id",
    title: "Contract address with no id",
    why: "Nobody can tell whose deposit this is. Guessing gives one customer another person's money.",
    payments: 1,
    careful: pass("Nobody was credited.", credit("mock-ada", "0"), credit("mock-grace", "0")),
  },
  {
    id: "unknown-id",
    title: "Unknown customer id",
    why: "A mistyped id must not fall back to a default customer.",
    payments: 1,
    careful: pass("Nobody was credited.", credit("mock-ada", "0"), credit("mock-grace", "0")),
  },
  {
    id: "lookalike-token",
    title: "Lookalike token contract",
    why: "Anyone can deploy a contract that emits the same event. Trusting the event alone credits fake money.",
    payments: 1,
    careful: pass("The fake token was ignored.", credit("mock-ada", "0")),
    careless: fail("A worthless token was credited as if it were real.", credit("mock-ada", "0", "123456789012345678")),
  },
  {
    id: "wrong-issuer",
    title: "Right asset code, wrong issuer",
    why: "Asset codes aren't unique. Checking the code without the issuer credits a worthless copy.",
    payments: 1,
    careful: pass("The copy was ignored.", credit("mock-ada", "0")),
    careless: { verdict: "error", credits: [], detail: "The target stopped answering balance requests for 30 seconds." },
  },
  {
    id: "failed-tx",
    title: "Failed transaction",
    why: "A failed transaction moves no money. Crediting it pays out funds that never arrived.",
    payments: 1,
    careful: pass("Nobody was credited.", credit("mock-ada", "0")),
  },
  {
    id: "identical",
    title: "Two identical payments",
    why: "Duplicate checks that compare amount and sender throw away the second real payment.",
    payments: 2,
    careful: pass("Both payments were credited once each.", credit("mock-ada", "40000000")),
    careless: fail("The second payment was treated as a duplicate.", credit("mock-ada", "40000000", "20000000")),
  },
  {
    id: "one-stroop",
    title: "One stroop",
    why: "The smallest possible amount shows rounding and minimum amount bugs.",
    payments: 1,
    careful: pass("The single stroop was credited.", credit("mock-ada", "1")),
    careless: fail("The amount was rounded down to nothing.", credit("mock-ada", "1", "0")),
  },
];

export const mockHashes = (scenario: MockScenario) =>
  Array.from({ length: scenario.payments }, (_, index) => `MOCK-${scenario.id}-${index + 1}`);

export function mockResult(scenario: MockScenario, isCareless: boolean): ScenarioResult {
  const { id, title, why } = scenario;
  const outcome = (isCareless && scenario.careless) || scenario.careful;
  return { id, title, why, ...outcome, txHashes: mockHashes(scenario), durationMs: 900 };
}
