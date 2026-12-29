import type { ReactNode } from "react";

export function TopBar({ home, children }: { home: ReactNode; children?: ReactNode }) {
  return (
    <header className="top-bar">
      <div>
        {home}
        <div className="top-bar-end">{children}</div>
      </div>
    </header>
  );
}
