import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

const CHORD_ROUTES: Record<string, string> = {
  d: '/',
  h: '/heartbeats',
  i: '/incidents',
  s: '/status-pages',
  w: '/workspace'
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return (
    target.closest('[contenteditable="true"], [contenteditable=""], [role="textbox"]') !== null
  );
}

function isDialogOpen(): boolean {
  return document.querySelector('[role="dialog"]') !== null;
}

export interface KeyboardShortcutHandlers {
  onOpenHelp: () => void;
  onOpenSearch: () => void;
  onNewMonitor?: () => void;
}

export function useKeyboardShortcuts(handlers: KeyboardShortcutHandlers): void {
  const navigate = useNavigate();
  const handlersRef = useRef(handlers);
  const pendingGRef = useRef<number | null>(null);

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    const clearPendingG = () => {
      if (pendingGRef.current !== null) {
        window.clearTimeout(pendingGRef.current);
        pendingGRef.current = null;
      }
    };

    const schedulePendingG = () => {
      clearPendingG();
      pendingGRef.current = window.setTimeout(() => {
        pendingGRef.current = null;
      }, 1_000);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;

      const key = event.key;

      if (key === '?') {
        if (isDialogOpen()) return;
        event.preventDefault();
        clearPendingG();
        handlersRef.current.onOpenHelp();
        return;
      }

      if (isDialogOpen()) {
        clearPendingG();
        return;
      }

      if (pendingGRef.current !== null) {
        const lower = key.toLowerCase();
        if (!event.shiftKey && lower === 'g') {
          schedulePendingG();
          return;
        }
        const destination = !event.shiftKey ? CHORD_ROUTES[lower] : undefined;
        clearPendingG();
        if (destination) {
          event.preventDefault();
          navigate(destination);
          return;
        }
      }

      if (key === '/') {
        event.preventDefault();
        handlersRef.current.onOpenSearch();
        return;
      }

      if (event.shiftKey) return;

      if (key === 'n' && handlersRef.current.onNewMonitor) {
        event.preventDefault();
        handlersRef.current.onNewMonitor();
        return;
      }

      if (key === 'g') {
        schedulePendingG();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearPendingG();
    };
  }, [navigate]);
}
