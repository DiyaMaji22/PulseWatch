import { Fragment } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';

interface ShortcutEntry {
  description: string;
  combos: string[][];
}

interface ShortcutGroup {
  title: string;
  items: ShortcutEntry[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'General',
    items: [
      { description: 'Toggle keyboard shortcuts', combos: [['?']] },
      { description: 'Quick search', combos: [['⌘K'], ['/']] },
      { description: 'New monitor on Dashboard', combos: [['n']] }
    ]
  },
  {
    title: 'Navigation',
    items: [
      { description: 'Dashboard', combos: [['g', 'd']] },
      { description: 'Heartbeats', combos: [['g', 'h']] },
      { description: 'Incidents', combos: [['g', 'i']] },
      { description: 'Status pages', combos: [['g', 's']] },
      { description: 'Workspace', combos: [['g', 'w']] }
    ]
  }
];

interface ShortcutsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ShortcutsModal({ open, onOpenChange }: ShortcutsModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-5">
        <DialogHeader>
          <p className="editorial-kicker">Reference</p>
          <DialogTitle>Keyboard Shortcuts</DialogTitle>
          <DialogDescription>
            Press <span className="font-medium text-foreground">g</span> followed by a letter within
            one second to jump between sections.
          </DialogDescription>
        </DialogHeader>

        <div className="editorial-rule-double -my-1" aria-hidden="true" />

        <div className="space-y-5">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title}>
              <h3 className="editorial-kicker mb-2 text-[10px]">{group.title}</h3>
              <ul className="divide-y divide-border border-y border-border">
                {group.items.map((item) => (
                  <li
                    key={item.description}
                    className="flex items-center justify-between gap-4 py-2 text-sm"
                  >
                    <span className="text-foreground">{item.description}</span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {item.combos.map((combo, comboIndex) => (
                        <Fragment key={`${item.description}-${combo.join('-')}`}>
                          {comboIndex > 0 && (
                            <span className="text-[11px] text-muted-foreground">/</span>
                          )}
                          <span className="flex items-center gap-1">
                            {combo.map((key) => (
                              <kbd
                                key={key}
                                className="inline-flex min-w-[1.5rem] items-center justify-center rounded-[var(--radius)] border border-border bg-secondary px-1.5 py-0.5 font-sans text-[11px] font-medium leading-none text-foreground"
                              >
                                {key}
                              </kbd>
                            ))}
                          </span>
                        </Fragment>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default ShortcutsModal;
