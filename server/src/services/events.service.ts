import type { Request, Response } from 'express';

export const MAX_CLIENTS_PER_WORKSPACE = 25;
export const MAX_TOTAL_CLIENTS = 500;
const MAX_PENDING_BYTES = 256 * 1024;
const KEEPALIVE_INTERVAL_MS = 25_000;

const clientsByWorkspace = new Map<string, Set<Response>>();
const streamCleanups = new WeakMap<Response, () => void>();

export function getActiveStreamCount(workspaceId?: string): number {
  if (workspaceId !== undefined) {
    return clientsByWorkspace.get(String(workspaceId))?.size ?? 0;
  }
  let total = 0;
  for (const clients of clientsByWorkspace.values()) {
    total += clients.size;
  }
  return total;
}

export function subscribeWorkspaceEvents(
  workspaceId: string,
  req: Request,
  res: Response
): boolean {
  const key = String(workspaceId);
  const existing = clientsByWorkspace.get(key);
  if (
    (existing?.size ?? 0) >= MAX_CLIENTS_PER_WORKSPACE ||
    getActiveStreamCount() >= MAX_TOTAL_CLIENTS
  ) {
    return false;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  req.socket?.setTimeout(0);
  res.flushHeaders?.();

  const clients = existing ?? new Set<Response>();
  if (!existing) {
    clientsByWorkspace.set(key, clients);
  }
  clients.add(res);

  let closed = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  const cleanup = (): void => {
    if (closed) return;
    closed = true;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    streamCleanups.delete(res);
    const current = clientsByWorkspace.get(key);
    if (current) {
      current.delete(res);
      if (current.size === 0) {
        clientsByWorkspace.delete(key);
      }
    }
  };

  streamCleanups.set(res, cleanup);
  req.on('close', cleanup);
  res.on('close', cleanup);

  try {
    res.write(': connected\n\n');
  } catch {
    cleanup();
    return true;
  }

  timer = setInterval(() => {
    if (res.writableEnded || res.destroyed) {
      cleanup();
      return;
    }
    try {
      res.write(': keepalive\n\n');
    } catch {
      cleanup();
    }
  }, KEEPALIVE_INTERVAL_MS);
  timer.unref?.();

  return true;
}

export function publishWorkspaceEvent(
  workspaceId: unknown,
  event: string,
  data: Record<string, unknown> = {}
): void {
  if (!workspaceId) return;
  const key = String(workspaceId);
  const clients = clientsByWorkspace.get(key);
  if (!clients || clients.size === 0) return;

  const safeEvent = event.replace(/[\r\n]/g, '');
  const payload = `event: ${safeEvent}\ndata: ${JSON.stringify({
    event: safeEvent,
    timestamp: new Date().toISOString(),
    data
  })}\n\n`;

  for (const res of [...clients]) {
    if (res.writableEnded || res.destroyed || res.writableLength > MAX_PENDING_BYTES) {
      streamCleanups.get(res)?.();
      clients.delete(res);
      continue;
    }
    try {
      res.write(payload);
    } catch {
      streamCleanups.get(res)?.();
      clients.delete(res);
    }
  }

  if (clients.size === 0) {
    clientsByWorkspace.delete(key);
  }
}
