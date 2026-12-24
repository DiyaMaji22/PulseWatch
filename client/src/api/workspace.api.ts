import type {
  AcceptInvitationResult,
  ApiMessageResponse,
  AssignableWorkspaceRole,
  CreatedWebhook,
  CreateWebhookPayload,
  InvitationResult,
  InviteMemberPayload,
  SloRange,
  SloReport,
  UpdateWorkspacePayload,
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
