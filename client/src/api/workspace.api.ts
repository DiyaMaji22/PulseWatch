import type {
  AcceptInvitationResult,
  ApiKeyScope,
  ApiMessageResponse,
  AssignableWorkspaceRole,
  CreatedWebhook,
  CreatedWorkspaceApiKey,
  CreateWebhookPayload,
  InvitationResult,
  InviteMemberPayload,
  SloRange,
  SloReport,
  UpdateWorkspacePayload,
  WebhookDelivery,
  WorkspaceApiKey,
  WorkspaceDetails,
  WorkspaceMembership,
  WorkspaceRecord
} from '../types';
import api from './axios';
import { request } from './request';

export const getWorkspace = (signal?: AbortSignal) =>
  request<WorkspaceDetails>({ method: 'get', url: '/workspace', signal });

export const getWorkspaces = (signal?: AbortSignal) =>
  request<WorkspaceMembership[]>({ method: 'get', url: '/workspace/memberships', signal });

export const updateWorkspace = (payload: UpdateWorkspacePayload) =>
  request<WorkspaceRecord>({ method: 'patch', url: '/workspace', data: payload });

export const inviteMember = (payload: InviteMemberPayload) =>
  request<InvitationResult>({ method: 'post', url: '/workspace/invitations', data: payload });

export const acceptInvitation = (token: string) =>
  request<AcceptInvitationResult>({
    method: 'post',
    url: '/workspace/invitations/accept',
    data: { token }
  });

export const updateMemberRole = (memberId: string, role: AssignableWorkspaceRole) =>
  request<{ id: string; role: AssignableWorkspaceRole }>({
    method: 'patch',
    url: `/workspace/members/${memberId}`,
    data: { role }
  });

export const removeMember = async (memberId: string): Promise<ApiMessageResponse> =>
  (
    await api.request<ApiMessageResponse>({
      method: 'delete',
      url: `/workspace/members/${memberId}`
    })
  ).data;

export const getSloReport = (range: SloRange = '30d', signal?: AbortSignal) =>
  request<SloReport>({ method: 'get', url: '/workspace/slo', params: { range }, signal });

export const createWorkspaceWebhook = (payload: CreateWebhookPayload) =>
  request<CreatedWebhook>({ method: 'post', url: '/workspace/webhooks', data: payload });

export const deleteWorkspaceWebhook = async (id: string): Promise<ApiMessageResponse> =>
  (await api.request<ApiMessageResponse>({ method: 'delete', url: `/workspace/webhooks/${id}` }))
    .data;

export const getWebhookDeliveries = (webhookId: string, signal?: AbortSignal) =>
  request<WebhookDelivery[]>({
    method: 'get',
    url: `/workspace/webhooks/${webhookId}/deliveries`,
    signal
  });

export const testWorkspaceWebhook = (webhookId: string) =>
  request<WebhookDelivery>({ method: 'post', url: `/workspace/webhooks/${webhookId}/test` });

export const getApiKeys = (signal?: AbortSignal) =>
  request<WorkspaceApiKey[]>({ method: 'get', url: '/workspace/api-keys', signal });

export const createApiKey = (payload: { name: string; scopes: ApiKeyScope[] }) =>
  request<CreatedWorkspaceApiKey>({ method: 'post', url: '/workspace/api-keys', data: payload });

export const revokeApiKey = async (keyId: string): Promise<ApiMessageResponse> =>
  (await api.request<ApiMessageResponse>({ method: 'delete', url: `/workspace/api-keys/${keyId}` }))
    .data;
