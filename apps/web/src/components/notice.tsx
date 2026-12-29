import { IconAlertTriangle, IconInfoCircle } from "@tabler/icons-react";
import type { ReactNode } from "react";

interface NoticeProps {
  tone: "problem" | "info";
  title: string;
  children?: ReactNode;
  action?: { label: string; onClick: () => void };
}

export function Notice({ tone, title, children, action }: NoticeProps) {
  const Icon = tone === "problem" ? IconAlertTriangle : IconInfoCircle;
  return (
    <div className={`notice notice-${tone}`} role={tone === "problem" ? "alert" : "status"}>
      <Icon size={22} stroke={1.75} aria-hidden />
      <div>
        <p className="notice-title">{title}</p>
        {children && <div className="notice-body">{children}</div>}
        {action && (
          <button type="button" className="button button-plain" onClick={action.onClick}>
            {action.label}
          </button>
        )}
      </div>
    </div>
  );
}
