// Ctrl/Cmd+K search across pages and monitors.
import { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { getMonitors } from '../api/monitor.api';
import { useAuth } from '../context/AuthContext';
import { isCanceledError } from '../utils/getErrorMessage';
import { navPages } from './nav';

interface PaletteItem {
  to: string;
  label: string;
  group: 'sections' | 'monitors';
}

interface CommandPaletteProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export default function CommandPalette({
  open: controlledOpen,
  onOpenChange
}: CommandPaletteProps) {
  const navigate = useNavigate();
  const { workspaceId } = useAuth();
  const [internalOpen, setInternalOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [monitors, setMonitors] = useState<PaletteItem[]>([]);

  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;

  const setOpen = useCallback(
    (next: boolean) => {
      if (isControlled) {
        onOpenChange?.(next);
      } else {
        setInternalOpen(next);
      }
      setQuery('');
      setActiveIndex(0);
    },
    [isControlled, onOpenChange]
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  useEffect(() => {
    setMonitors([]);
  }, [workspaceId]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    getMonitors(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setMonitors(
            items.map((m) => ({
              to: `/monitors/${m._id}`,
              label: m.name,
              group: 'monitors'
            }))
          );
        }
      })
      .catch((error: unknown) => {
        if (isCanceledError(error) || controller.signal.aborted) return;
        setMonitors([]);
      });
    return () => controller.abort();
  }, [open, workspaceId]);

  const pageResults: PaletteItem[] = navPages.map(({ to, label }) => ({
    to,
    label,
    group: 'sections'
  }));
  const normalizedQuery = query.trim().toLowerCase();
  const results = [...pageResults, ...monitors]
    .filter((r) => r.label.toLowerCase().includes(normalizedQuery))
    .slice(0, 8);
  const safeActiveIndex = results.length > 0 ? Math.min(activeIndex, results.length - 1) : 0;

  const sectionItems = results
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.group === 'sections');
  const monitorItems = results
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.group === 'monitors');

  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        hideClose
        aria-label="Quick search"
        aria-modal="true"
        className="top-[18%] max-w-lg translate-y-0 gap-0 overflow-hidden p-0"
      >
        <DialogTitle className="sr-only">Quick search</DialogTitle>
        <DialogDescription className="sr-only">
          Jump to a section or monitor using arrow keys and Enter.
        </DialogDescription>
        <div className="flex items-center gap-2 border-b border-border bg-card px-4 py-3">
          <Search size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <Input
            autoFocus
            aria-label="Search sections and monitors"
            placeholder="Jump to a section or monitor…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (results.length > 0) setActiveIndex((safeActiveIndex + 1) % results.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (results.length > 0) {
                  setActiveIndex((safeActiveIndex - 1 + results.length) % results.length);
                }
              } else if (e.key === 'Enter') {
                const target = results[safeActiveIndex] || results[0];
                if (target) go(target.to);
              }
            }}
            className="h-8 border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
          />
          <kbd className="hidden shrink-0 rounded-[var(--radius)] border border-border bg-secondary px-1.5 py-0.5 font-sans text-[10px] font-medium text-muted-foreground sm:inline">
            Esc
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto py-2">
          {results.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              No matching sections or monitors.
            </p>
          ) : (
            <>
              {sectionItems.length > 0 && (
                <div>
                  <p className="editorial-kicker px-4 pb-1 pt-1 text-[10px]">Sections</p>
                  {sectionItems.map(({ item, index }) => {
                    const isActive = index === safeActiveIndex;
                    return (
                      <button
                        key={item.to}
                        type="button"
                        aria-selected={isActive}
                        className={cn(
                          'flex w-full items-center justify-between border-l-2 px-4 py-2 text-left text-sm transition-colors',
                          isActive
                            ? 'border-foreground bg-secondary font-medium text-foreground'
                            : 'border-transparent text-muted-foreground hover:bg-secondary/60 hover:text-foreground'
                        )}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => go(item.to)}
                      >
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {sectionItems.length > 0 && monitorItems.length > 0 && (
                <div className="my-2 border-t border-border" />
              )}

              {monitorItems.length > 0 && (
                <div>
                  <p className="editorial-kicker px-4 pb-1 pt-1 text-[10px]">Monitors</p>
                  {monitorItems.map(({ item, index }) => {
                    const isActive = index === safeActiveIndex;
                    return (
                      <button
                        key={item.to}
                        type="button"
                        aria-selected={isActive}
                        className={cn(
                          'flex w-full items-center justify-between border-l-2 px-4 py-2 text-left font-serif text-[15px] transition-colors',
                          isActive
                            ? 'border-foreground bg-secondary font-medium text-foreground'
                            : 'border-transparent text-muted-foreground hover:bg-secondary/60 hover:text-foreground'
                        )}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => go(item.to)}
                      >
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
