import type {
  ApiMessageResponse,
  BulkMonitorAction,
  CreateStatusPagePayload,
  Incident,
  Monitor,
  MonitorPayload,
  MonitorStats,
  MonitorStatsSummary,
  PingResult,
  PublicStatusPageData,
  StatusPage,
  TimeRange,
  UptimeDayBucket
} from '../types';
import api from './axios';
import { request } from './request';

export interface MonitorListParams {
  tags?: string[];
  sort?: 'name' | 'status' | 'lastCheckedAt' | 'createdAt';
  order?: 'asc' | 'desc';
}

export const getMonitors = (signal?: AbortSignal, params?: MonitorListParams) =>
  request<Monitor[]>({
    method: 'get',
    url: '/monitors',
    params: params
      ? {
          ...(params.tags?.length ? { tags: params.tags.join(',') } : {}),
          ...(params.sort ? { sort: params.sort } : {}),
          ...(params.order ? { order: params.order } : {})
        }
      : undefined,
    signal
  });

export const getMonitor = (id: string, signal?: AbortSignal) =>
  request<Monitor>({ method: 'get', url: `/monitors/${id}`, signal });

export const getWorkspaceMonitorStats = (range: TimeRange = '24h', signal?: AbortSignal) =>
  request<Record<string, MonitorStatsSummary>>({
    method: 'get',
    url: '/monitors/stats',
    params: { range },
    signal
  });

export const createMonitor = (payload: MonitorPayload) =>
  request<Monitor>({ method: 'post', url: '/monitors', data: payload });

export const updateMonitor = (id: string, payload: MonitorPayload) =>
  request<Monitor>({ method: 'patch', url: `/monitors/${id}`, data: payload });

export const deleteMonitor = async (id: string): Promise<ApiMessageResponse> =>
  (await api.request<ApiMessageResponse>({ method: 'delete', url: `/monitors/${id}` })).data;

export const pingMonitor = (id: string, region: string | null = null) =>
  request<PingResult>({
    method: 'post',
    url: `/monitors/${id}/ping`,
    params: region ? { region } : {}
  });

export const getMonitorStats = (
  id: string,
  range: TimeRange = '24h',
  region: string | null = null,
  signal?: AbortSignal
) =>
  request<MonitorStats>({
    method: 'get',
    url: `/monitors/${id}/stats`,
    params: { range, ...(region ? { region } : {}) },
    signal
  });

export const getMonitorIncidents = (id: string, signal?: AbortSignal) =>
  request<Incident[]>({ method: 'get', url: `/monitors/${id}/incidents`, signal });

export const acknowledgeMonitorIncident = (monitorId: string, incidentId: string) =>
  request<Incident>({
    method: 'post',
    url: `/monitors/${monitorId}/incidents/${incidentId}/acknowledge`
  });

export const addIncidentNote = (monitorId: string, incidentId: string, text: string) =>
  request<Incident>({
    method: 'post',
    url: `/monitors/${monitorId}/incidents/${incidentId}/notes`,
    data: { text }
  });

export const resolveMonitorIncident = (monitorId: string, incidentId: string) =>
  request<Incident>({
    method: 'post',
    url: `/monitors/${monitorId}/incidents/${incidentId}/resolve`
  });

export const reopenMonitorIncident = (monitorId: string, incidentId: string) =>
  request<Incident>({
    method: 'post',
    url: `/monitors/${monitorId}/incidents/${incidentId}/reopen`
  });

export const bulkMonitors = (ids: string[], action: BulkMonitorAction, minutes?: number) =>
  request<{ action: BulkMonitorAction; count: number }>({
    method: 'post',
    url: '/monitors/bulk',
    data: { ids, action, ...(minutes !== undefined ? { minutes } : {}) }
  });

export const getMonitorUptimeHistory = (
  id: string,
  days = 30,
  region: string | null = null,
  signal?: AbortSignal
) =>
  request<UptimeDayBucket[]>({
    method: 'get',
    url: `/monitors/${id}/uptime-history`,
    params: { days, ...(region ? { region } : {}) },
    signal
  });

export const getStatusPages = (signal?: AbortSignal) =>
  request<StatusPage[]>({ method: 'get', url: '/status-pages', signal });

export const createStatusPage = (payload: CreateStatusPagePayload) =>
  request<StatusPage>({ method: 'post', url: '/status-pages', data: payload });

export const updateStatusPage = (id: string, payload: Partial<CreateStatusPagePayload>) =>
  request<StatusPage>({ method: 'patch', url: `/status-pages/${id}`, data: payload });

export const deleteStatusPage = async (id: string): Promise<ApiMessageResponse> =>
  (await api.request<ApiMessageResponse>({ method: 'delete', url: `/status-pages/${id}` })).data;

export const getPublicStatusPage = (slug: string, signal?: AbortSignal) =>
  request<PublicStatusPageData>({
    method: 'get',
    url: `/public/status/${encodeURIComponent(slug)}`,
    signal
  });

export const setMaintenance = (id: string, minutes: number) =>
  request<Monitor>({ method: 'put', url: `/monitors/${id}/maintenance`, data: { minutes } });

export const getWorkspaceIncidents = (signal?: AbortSignal) =>
  request<Incident[]>({ method: 'get', url: '/monitors/incidents', signal });
