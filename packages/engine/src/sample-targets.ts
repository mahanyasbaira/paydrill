import type { SampleTarget } from "@paydrill/shared";

/**
 * Both are samples we wrote, not real companies. Nothing else in the engine
 * knows about them: they are drilled through the same HTTP protocol as any target.
 */
export const SAMPLE_TARGETS: SampleTarget[] = [
  {
    name: "Careful Shop (sample)",
    url: "http://127.0.0.1:4201",
    description: "A sample shop we wrote to show correct deposit handling.",
  },
  {
    name: "Naive Shop (sample)",
    url: "http://127.0.0.1:4202",
    description: "A sample shop we wrote with realistic mistakes left in on purpose.",
  },
];
