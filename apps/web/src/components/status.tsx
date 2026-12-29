import {
  IconAlertTriangleFilled,
  IconCircle,
  IconCircleCheckFilled,
  IconCircleDashed,
  IconCircleMinus,
  IconCircleXFilled,
  IconLoader2,
} from "@tabler/icons-react";
import type { ScenarioStatus } from "../lib/run-state.ts";

export const statusDisplay: Record<ScenarioStatus, { label: string; Icon: typeof IconCircle }> = {
  pass: { label: "Passed", Icon: IconCircleCheckFilled },
  fail: { label: "Mismatch", Icon: IconCircleXFilled },
  error: { label: "Unavailable", Icon: IconAlertTriangleFilled },
  skipped: { label: "Skipped", Icon: IconCircleMinus },
  running: { label: "Running", Icon: IconLoader2 },
  waiting: { label: "Waiting", Icon: IconCircle },
  "not-finished": { label: "Not finished", Icon: IconCircleDashed },
  "not-run": { label: "Not run", Icon: IconCircleDashed },
};

export function StatusIcon({ status, size = 20 }: { status: ScenarioStatus; size?: number }) {
  const { label, Icon } = statusDisplay[status];
  return (
    <span className="status-icon" data-status={status}>
      <Icon size={size} stroke={1.75} aria-hidden />
      <span className="visually-hidden">{label}</span>
    </span>
  );
}
