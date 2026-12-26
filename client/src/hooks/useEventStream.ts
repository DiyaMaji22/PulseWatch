import { useEffect, useRef } from 'react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';

const INITIAL_BACKOFF_MS = 2_000;
const MAX_BACKOFF_MS = 30_000;
const STABLE_CONNECTION_MS = 10_000;

function stripFieldPrefix(line: string, prefix: string): string {
  const rest = line.slice(prefix.length);
  return rest.startsWith(' ') ? rest.slice(1) : rest;
}

function parseSseData(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed };
  } catch {
    return { raw };
  }
}

function parseSseBlock(block: string): { event: string; data: Record<string, unknown> } | null {
  let eventName = 'message';
  const dataLines: string[] = [];

  for (const line of block.split('\n')) {
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      eventName = stripFieldPrefix(line, 'event:').trim() || 'message';
    } else if (line.startsWith('data:')) {
      dataLines.push(stripFieldPrefix(line, 'data:'));
    }
  }

  if (dataLines.length === 0) return null;
  return {
    event: eventName,
    data: parseSseData(dataLines.join('\n'))
  };
}

export function useEventStream(
  events: string[],
  onEvent: (event: string, data: Record<string, unknown>) => void,
  enabled = true
): void {
  const { token, workspaceId } = useAuth();
  const eventsRef = useRef<string[]>(events);
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    eventsRef.current = events;
  }, [events]);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!enabled || !token) return;

    const baseURL = (api.defaults.baseURL || 'http://localhost:5000/api').replace(/\/+$/, '');
    const url = `${baseURL}/events`;

    let active = true;
    let attempt = 0;
    let controller: AbortController | null = null;
    let retryTimer: number | null = null;

    const clearRetryTimer = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const scheduleReconnect = () => {
      if (!active) return;
      clearRetryTimer();
      const delay = Math.min(INITIAL_BACKOFF_MS * 2 ** attempt, MAX_BACKOFF_MS);
      attempt += 1;
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        void connect();
      }, delay);
    };

    const connect = async () => {
      if (!active) return;

      const nextController = new AbortController();
      controller = nextController;
      const connectedAt = Date.now();
      let receivedEvent = false;

      const headers: Record<string, string> = {
        Accept: 'text/event-stream',
        Authorization: `Bearer ${token}`
      };
      if (workspaceId) {
        headers['x-workspace-id'] = workspaceId;
      }

      try {
        const response = await fetch(url, {
          method: 'GET',
          headers,
          cache: 'no-store',
          signal: nextController.signal
        });

        if (response.status === 401 || response.status === 403) {
          return;
        }

        if (!response.ok || !response.body) {
          throw new Error(`Event stream responded with status ${response.status}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (active && !nextController.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          buffer = buffer.replace(/\r\n/g, '\n');

          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() ?? '';

          for (const block of blocks) {
            const message = parseSseBlock(block);
            if (!message) continue;
            receivedEvent = true;
            attempt = 0;
            if (eventsRef.current.includes(message.event)) {
              onEventRef.current(message.event, message.data);
            }
          }
        }

        if (receivedEvent || Date.now() - connectedAt >= STABLE_CONNECTION_MS) {
          attempt = 0;
        }

        if (active && !nextController.signal.aborted) {
          scheduleReconnect();
        }
      } catch {
        if (!active || nextController.signal.aborted) return;
        scheduleReconnect();
      } finally {
        if (controller === nextController) {
          controller = null;
        }
      }
    };

    void connect();

    return () => {
      active = false;
      clearRetryTimer();
      controller?.abort();
      controller = null;
    };
  }, [enabled, token, workspaceId]);
}

export default useEventStream;
