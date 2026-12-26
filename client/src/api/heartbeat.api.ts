import type { ApiMessageResponse } from '../types';
import api from './axios';
import { request } from './request';

export interface HeartbeatPing {
  at: string;
  ok: boolean;
}

export interface Heartbeat {
  _id: string;
  name: string;
  periodMinutes: number;
  graceMinutes: number;
  status: 'UP' | 'DOWN' | 'PENDING';
  lastPingAt: string | null;
  dueAt?: string | null;
  recentPings?: HeartbeatPing[];
}

export interface CreatedHeartbeat extends Heartbeat {
  token: string;
}

export const getHeartbeats = (signal?: AbortSignal) =>
  request<Heartbeat[]>({ url: '/heartbeats', signal });

export const createHeartbeat = (data: {
  name: string;
  periodMinutes: number;
  graceMinutes: number;
}) => request<CreatedHeartbeat>({ method: 'post', url: '/heartbeats', data });

export const rotateHeartbeat = (id: string) =>
  request<CreatedHeartbeat>({ method: 'post', url: `/heartbeats/${id}/rotate` });

export const deleteHeartbeat = async (id: string): Promise<ApiMessageResponse> =>
  (await api.request<ApiMessageResponse>({ method: 'delete', url: `/heartbeats/${id}` })).data;
