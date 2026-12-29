import * as Tabs from "@radix-ui/react-tabs";
import { IconChevronRight } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Drawer } from "vaul";
import { useMediaQuery } from "../hooks/use-media-query.ts";
import { groupCases, type Case } from "../lib/cases.ts";
import { CaseDetail } from "./case-detail.tsx";
import { StatusIcon } from "./status.tsx";

interface CaseInspectorProps {
  cases: Case[];
  selected: Case;
  onSelect: (id: string) => void;
  toolbar?: ReactNode;
  /** On a phone, shown above the list so the first result is visible without a tap. */
  lead?: Case;
}

/** A list of cases beside the one you picked. On a phone the detail opens as a sheet. */
export function CaseInspector(props: CaseInspectorProps) {
  const isWide = useMediaQuery("(min-width: 820px)");
  return isWide ? <SplitView {...props} /> : <StackedView {...props} />;
}

function SplitView({ cases, selected, onSelect, toolbar }: CaseInspectorProps) {
  return (
    <Tabs.Root className="inspector" orientation="vertical" value={selected.info.id} onValueChange={onSelect}>
      {toolbar && <div className="inspector-toolbar">{toolbar}</div>}
      <Tabs.List className="sidebar" aria-label="Cases">
        <ResultStrip cases={cases} />
        {groupCases(cases).map((group) => (
          <div key={group.label} className="group" role="presentation">
            <p className="group-label" aria-hidden>
              {group.label}
            </p>
            {group.cases.map((item) => (
              <Tabs.Trigger key={item.info.id} value={item.info.id} className="row" data-case={item.info.id}>
                <StatusIcon status={item.status} />
                <span className="row-title">{item.info.title}</span>
              </Tabs.Trigger>
            ))}
          </div>
        ))}
      </Tabs.List>
      <Tabs.Content className="pane" value={selected.info.id} key="pane">
        <CaseDetail item={selected} />
      </Tabs.Content>
    </Tabs.Root>
  );
}

function StackedView({ cases, toolbar, lead }: CaseInspectorProps) {
  return (
    <div className="inspector">
      {toolbar && <div className="inspector-toolbar">{toolbar}</div>}
      {lead && (
        <div className="pane">
          <CaseDetail item={lead} />
        </div>
      )}
      <div className="sidebar">
        <ResultStrip cases={cases} />
        {groupCases(cases).map((group) => (
          <section key={group.label} className="group" aria-label={group.label}>
            <p className="group-label">{group.label}</p>
            {group.cases.map((item) => (
              <Drawer.Root key={item.info.id}>
                <Drawer.Trigger className="row" data-case={item.info.id}>
                  <StatusIcon status={item.status} />
                  <span className="row-title">{item.info.title}</span>
                  <IconChevronRight className="chevron" size={18} stroke={1.75} aria-hidden />
                </Drawer.Trigger>
                <Drawer.Portal>
                  <Drawer.Overlay className="scrim" />
                  <Drawer.Content className="sheet" aria-describedby={undefined}>
                    <div className="sheet-header">
                      <Drawer.Handle className="grabber" />
                      <Drawer.Title>{item.info.title}</Drawer.Title>
                      <Drawer.Close className="button button-text">Done</Drawer.Close>
                    </div>
                    <div className="sheet-body">
                      <CaseDetail item={item} hideTitle />
                    </div>
                  </Drawer.Content>
                </Drawer.Portal>
              </Drawer.Root>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

/** One mark per case, in list order. The list says the same thing in words. */
function ResultStrip({ cases }: { cases: Case[] }) {
  return (
    <div className="strip" aria-hidden>
      {groupCases(cases).flatMap((group) => group.cases.map(({ info, status }) => <span key={info.id} data-status={status} />))}
    </div>
  );
}
