// Modern slim, collapsible sidebar navigation with an editorial background masthead.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { HelpCircle, LogOut, Search } from 'lucide-react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '../context/AuthContext';
import { cn } from '@/lib/utils';
import AuroraBackdrop from './AuroraBackdrop';
import CommandPalette from './CommandPalette';
import ShortcutsModal from './ShortcutsModal';
import ThemeToggle from './ThemeToggle';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { navPages } from './nav';

const STORAGE_KEY = 'pulsewatch_sidebar_collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function HamburgerIcon({ collapsed }: { collapsed: boolean }) {
  return (
    <span
      className="flex h-4 w-4 flex-col items-center justify-center gap-[3px]"
      aria-hidden="true"
    >
      <span
        className={cn(
          'ease-editorial block h-[1.5px] rounded-full bg-current transition-all duration-300',
          collapsed ? 'w-3.5' : 'w-4'
        )}
      />
      <span
        className={cn(
          'ease-editorial block h-[1.5px] rounded-full bg-current transition-all duration-300',
          collapsed ? 'w-2.5' : 'w-4'
        )}
      />
      <span
        className={cn(
          'ease-editorial block h-[1.5px] rounded-full bg-current transition-all duration-300',
          collapsed ? 'w-3.5' : 'w-4'
        )}
      />
    </span>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const { user, workspaceId, logout } = useAuth();
  const location = useLocation();
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, String(collapsed));
    } catch {
      // Ignore storage quota or privacy-mode errors.
    }
  }, [collapsed]);

  const handleOpenHelp = useCallback(() => {
    setShortcutsOpen((open) => !open);
  }, []);

  const handleOpenSearch = useCallback(() => {
    const searchInput = document.querySelector<HTMLInputElement>('[data-search-input]');
    if (searchInput) {
      searchInput.focus();
      searchInput.select();
      return;
    }
    setSearchOpen(true);
  }, []);

  const handleNewMonitor = useCallback(() => {
    if (location.pathname === '/') {
      window.dispatchEvent(new CustomEvent('pulsewatch:new-monitor'));
    }
  }, [location.pathname]);

  useKeyboardShortcuts({
    onOpenHelp: handleOpenHelp,
    onOpenSearch: handleOpenSearch,
    onNewMonitor: handleNewMonitor
  });

  return (
    <div className="relative min-h-screen bg-background md:flex">
      {/* Subtle cobalt -> ember ambient aurora in dark mode behind content */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 print:hidden">
        <AuroraBackdrop intensity="ambient" />
      </div>

      {/* Persistent full-page editorial masthead watermark sitting behind content */}
      <div
        aria-hidden="true"
        className={cn(
          'ease-editorial pointer-events-none fixed inset-0 z-0 flex select-none flex-col items-center justify-center overflow-hidden px-6 text-center transition-all duration-500',
          collapsed ? 'opacity-100 md:pl-14' : 'opacity-65 md:pl-56'
        )}
      >
        <p className="font-sans text-xs font-semibold uppercase tracking-[0.42em] text-foreground/[0.11] sm:text-sm">
          Live Monitoring Edition
        </p>
        <p className="mt-2 font-serif text-[clamp(3.5rem,12.5vw,11rem)] font-bold leading-none tracking-[-0.03em] text-foreground/[0.065]">
          PulseWatch
        </p>
        <div className="mt-4 h-[5px] w-[min(64vw,40rem)] border-b border-t-2 border-foreground/[0.11]" />
      </div>

      {/* Slim, modern collapsible sidebar (desktop) & top bar drawer (mobile) */}
      <aside
        data-collapsed={collapsed ? 'true' : 'false'}
        className={cn(
          'md:ease-editorial relative z-20 border-b border-border bg-card/95 backdrop-blur-sm md:sticky md:top-0 md:flex md:h-screen md:shrink-0 md:flex-col md:overflow-x-hidden md:border-b-0 md:border-r md:transition-[width] md:duration-300',
          collapsed ? 'md:w-14' : 'md:w-56'
        )}
      >
        {/* Top row: triple-line toggle + blended PulseWatch masthead */}
        <div
          className={cn(
            'md:ease-editorial flex h-16 items-center px-3 md:transition-[padding] md:duration-300',
            collapsed ? 'md:justify-center md:px-0' : 'justify-between md:gap-2 md:px-3'
          )}
        >
          <div
            className={cn(
              'flex min-w-0 flex-1 items-center',
              collapsed ? 'md:justify-center md:gap-0' : 'gap-2.5'
            )}
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="h-8 w-8 shrink-0 text-foreground md:hidden"
            >
              <HamburgerIcon collapsed={!mobileMenuOpen} />
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setCollapsed((value) => !value)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!collapsed}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden h-8 w-8 shrink-0 text-foreground hover:bg-secondary md:inline-flex"
            >
              <HamburgerIcon collapsed={collapsed} />
            </Button>

            <Link
              to="/home"
              title="PulseWatch home"
              className={cn(
                'ease-editorial min-w-0 overflow-hidden transition-all duration-300 hover:opacity-80',
                collapsed
                  ? 'md:pointer-events-none md:w-0 md:flex-none md:-translate-x-2 md:opacity-0'
                  : 'md:flex-1 md:translate-x-0 md:opacity-100'
              )}
            >
              <p className="whitespace-nowrap font-sans text-[8px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">
                Live Monitoring Edition
              </p>
              <p className="mt-0.5 whitespace-nowrap font-display text-[20px] font-medium leading-none tracking-tight text-foreground">
                PulseWatch
              </p>
            </Link>
          </div>

          <div className="flex shrink-0 items-center gap-1 md:hidden">
            <ThemeToggle />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setSearchOpen(true)}
              aria-label="Search"
              title="Search (Ctrl+K)"
            >
              <Search size={16} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={logout}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={16} />
            </Button>
          </div>
        </div>

        {/* Blended editorial double rule — fades cleanly away when collapsed */}
        <div
          aria-hidden="true"
          className={cn(
            'ease-editorial mx-3 overflow-hidden transition-all duration-300',
            collapsed ? 'md:my-0 md:h-0 md:opacity-0' : 'mb-3 h-[5px] opacity-100'
          )}
        >
          <div className="editorial-rule-double" />
        </div>

        {/* Desktop quick search button */}
        <div className={cn('mb-3 hidden px-2.5 md:block', collapsed && 'px-2')}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            title="Search (Ctrl+K)"
            className={cn(
              'ease-editorial h-8 w-full overflow-hidden font-normal normal-case tracking-normal text-muted-foreground transition-all duration-300 hover:text-foreground',
              collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
            )}
          >
            <span className={cn('flex items-center', collapsed ? 'gap-0' : 'gap-2')}>
              <Search size={14} className="shrink-0" />
              <span
                className={cn(
                  'overflow-hidden whitespace-nowrap text-xs transition-all duration-200',
                  collapsed ? 'w-0 opacity-0' : 'w-auto opacity-100'
                )}
              >
                Search…
              </span>
            </span>
            {!collapsed && (
              <kbd className="rounded-[var(--radius)] border border-border bg-secondary px-1 py-0.5 font-sans text-[9px] font-medium text-muted-foreground">
                ⌘K
              </kbd>
            )}
          </Button>
        </div>

        {/* Desktop primary navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden flex-1 flex-col gap-0.5 px-2 md:flex"
        >
          {navPages.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              title={collapsed ? label : undefined}
              className={({ isActive }) =>
                cn(
                  'ease-editorial group relative flex h-9 items-center overflow-hidden rounded-[var(--radius)] border-l-2 text-[13px] transition-all duration-200',
                  collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5',
                  isActive
                    ? 'border-foreground bg-secondary font-medium text-foreground'
                    : 'border-transparent text-muted-foreground hover:bg-secondary/60 hover:text-foreground'
                )
              }
            >
              <Icon size={16} className="shrink-0" />
              <span
                className={cn(
                  'ease-editorial overflow-hidden whitespace-nowrap transition-all duration-200',
                  collapsed ? 'w-0 -translate-x-1 opacity-0' : 'w-auto translate-x-0 opacity-100'
                )}
              >
                {label}
              </span>
            </NavLink>
          ))}
        </nav>

        {/* Mobile animated drawer navigation */}
        <div
          aria-hidden={!mobileMenuOpen}
          className={cn(
            'ease-editorial grid transition-[grid-template-rows,opacity,visibility] duration-300 md:hidden',
            mobileMenuOpen
              ? 'visible grid-rows-[1fr] opacity-100'
              : 'pointer-events-none invisible grid-rows-[0fr] opacity-0'
          )}
        >
          <div className="overflow-hidden">
            <nav aria-label="Primary navigation" className="flex flex-col gap-0.5 px-3 pb-3">
              {navPages.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/'}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-[var(--radius)] border-l-2 px-3 py-2 text-sm transition-colors',
                      isActive
                        ? 'border-foreground bg-secondary font-medium text-foreground'
                        : 'border-transparent text-muted-foreground hover:bg-secondary/60 hover:text-foreground'
                    )
                  }
                >
                  <Icon size={16} className="shrink-0" />
                  <span>{label}</span>
                </NavLink>
              ))}
              {user?.email && (
                <p className="mt-2 truncate border-t border-border px-3 pt-2 text-[11px] text-muted-foreground">
                  {user.email}
                </p>
              )}
            </nav>
          </div>
        </div>

        {/* Desktop footer */}
        <div
          className={cn(
            'mt-auto hidden border-t border-border py-3 md:flex',
            collapsed ? 'flex-col items-center px-0' : 'items-center justify-between gap-2 px-2.5'
          )}
        >
          <div
            className={cn(
              'ease-editorial min-w-0 overflow-hidden transition-all duration-200',
              collapsed ? 'h-0 w-0 -translate-x-1 opacity-0' : 'flex-1 translate-x-0 opacity-100'
            )}
          >
            <p className="editorial-kicker text-[9px]">Signed in</p>
            <p className="truncate text-[11px] text-foreground" title={user?.email}>
              {user?.email}
            </p>
          </div>
          <div
            className={cn('flex shrink-0 items-center', collapsed ? 'flex-col gap-1' : 'gap-0.5')}
          >
            <ThemeToggle />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="h-8 w-8 shrink-0"
            >
              <HelpCircle size={15} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={logout}
              aria-label="Sign out"
              title="Sign out"
              className="h-8 w-8 shrink-0"
            >
              <LogOut size={15} />
            </Button>
          </div>
        </div>
      </aside>

      {/* Main page content sitting cleanly above the background masthead watermark */}
      <div key={workspaceId} className="relative z-10 min-w-0 flex-1">
        {children}
      </div>

      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
      <ShortcutsModal open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  );
}
