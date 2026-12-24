// Shapes returned by and sent to the PulseWatch API.
export type MonitorStatus = 'UP' | 'DOWN' | 'PENDING';
export type IncidentStatus = 'OPEN' | 'RESOLVED';
export type SslStatus = 'VALID' | 'INVALID' | 'NOT_APPLICABLE' | 'UNKNOWN';
export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'viewer';
export type AssignableWorkspaceRole = Exclude<WorkspaceRole, 'owner'>;
export type HttpMethod = 'GET' | 'HEAD';
export type TimeRange = '24h' | '7d' | '30d';
export type SloRange = '7d' | '30d';
export type WebhookEvent =
  | 'incident.opened'
  | 'incident.acknowledged'
  | 'incident.escalated'
  | 'incident.resolved'
  | 'ssl.expiring';

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface ApiMessageResponse {
  success: boolean;
  message: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  defaultWorkspaceId?: string | null;
  createdAt?: string;
}

export interface WorkspaceSettings {
  sloTargetPercentage: number;
  escalationMinutes: number;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
}

export interface WorkspaceRecord {
  _id: string;
  name: string;
  slug: string;
  ownerId?: string;
  settings?: WorkspaceSettings;
}

export interface WorkspaceMembership {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
  active: boolean;
}

export interface WorkspaceMember {
  id: string;
  userId?: string;
  name?: string;
  email?: string;
  role: WorkspaceRole;
  joinedAt?: string;
}

export interface WorkspaceWebhook {
  _id: string;
  id?: string;
  name: string;
  url: string;
  events: WebhookEvent[];
  enabled: boolean;
  lastDeliveredAt?: string | null;
  lastFailureAt?: string | null;
  createdAt?: string;
}

export interface WorkspaceDetails {
  workspace: WorkspaceRecord;
  currentRole: WorkspaceRole;
  members: WorkspaceMember[];
  webhooks: WorkspaceWebhook[];
}

export interface AuthSession {
  user: User;
  workspace?: WorkspaceSummary;
  token: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
}

export interface ResponseValidation {
  type: 'none' | 'contains' | 'json';
  text: string;
  path: string;
  operator: 'exists' | 'equals' | 'contains';
  value: string;
}

export interface MonitorNotificationsSummary {
  emailEnabled: boolean;
  hasDiscordWebhook: boolean;
  hasTelegram: boolean;
}

export interface MonitorNotificationsInput {
  emailEnabled: boolean;
  discordWebhook?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
}

export interface RegionalStatus {
  region: string;
  status: MonitorStatus;
  consecutiveFailures?: number;
  lastCheckedAt?: string | null;
  responseTimeMs?: number | null;
}

export interface SslInfo {
  status: SslStatus;
  expiresAt?: string | null;
  daysRemaining?: number | null;
  issuer?: string | null;
  error?: string | null;
  checkedAt?: string | null;
}

export interface Monitor {
  _id: string;
  name: string;
  url: string;
  method?: HttpMethod;
  status: MonitorStatus;
  intervalMinutes: 1 | 5 | 15;
  expectedStatus?: number;
  timeoutMs?: number;
  isPaused: boolean;
  targetRegions?: string[];
  regionalStatuses?: RegionalStatus[];
  responseValidation?: Partial<ResponseValidation>;
  notifications?: MonitorNotificationsSummary;
  hasCustomHeaders?: boolean;
  requestHeaders?: Record<string, string>;
  ssl?: SslInfo;
  lastCheckedAt?: string | null;
  maintenanceUntil?: string | null;
}

export interface MonitorPayload {
  name?: string;
  url?: string;
  method?: HttpMethod;
  intervalMinutes?: 1 | 5 | 15;
  expectedStatus?: number;
  timeoutMs?: number;
  isPaused?: boolean;
  targetRegions?: string[];
  requestHeaders?: Record<string, string>;
  responseValidation?: ResponseValidation;
  notifications?: MonitorNotificationsInput;
}

export interface CheckLog {
  _id?: string;
  checkedAt: string;
  responseTimeMs: number;
  isUp: boolean;
  statusCode?: number | null;
  errorMessage?: string | null;
  sslStatus?: SslStatus;
  region?: string;
  inMaintenance?: boolean;
}

export interface MonitorStatsSummary {
  totalChecks: number;
  uptimePercentage: number;
  avgResponseTimeMs: number;
}

export interface MonitorStats extends MonitorStatsSummary {
  range: TimeRange;
  region: string;
  since: string;
  p95ResponseTimeMs: number;
  minResponseTimeMs: number;
  maxResponseTimeMs: number;
  logs: CheckLog[];
}

export interface PingResult {
  log: CheckLog;
  monitor: Monitor | null;
}

export interface Summary {
  total: number;
  up: number;
  down: number;
  latency: number;
}

export interface Incident {
  _id: string;
  monitorId: string;
  monitorName?: string;
  status: IncidentStatus;
  region: string;
  cause: string;
  startedAt: string;
  resolvedAt?: string | null;
  acknowledgedAt?: string | null;
  acknowledgedBy?: string | null;
  escalationCount?: number;
}

export interface StatusPage {
  _id: string;
  slug: string;
  title: string;
  description: string;
  monitorIds: string[];
  isPublic: boolean;
  publicUrl: string;
}

export interface CreateStatusPagePayload {
  title: string;
  slug?: string;
  description?: string;
  monitorIds: string[];
  isPublic: boolean;
}

export interface PublicServiceIncident {
  region: string;
  startedAt: string;
  cause: string;
}

export interface PublicService {
  id: string;
  name: string;
  status: MonitorStatus;
  regions?: RegionalStatus[];
  lastCheckedAt?: string | null;
  uptimePercentage: number;
  currentIncidents?: PublicServiceIncident[];
  currentIncident?: PublicServiceIncident | null;
  sslStatus: SslStatus;
  sslDaysRemaining: number | null;
}

export interface PublicStatusPageData {
  title: string;
  description: string;
  slug: string;
  overallStatus: 'OPERATIONAL' | 'DEGRADED' | 'UNKNOWN';
  updatedAt: string;
  services: PublicService[];
}

export interface UpdateWorkspacePayload {
  name?: string;
  sloTargetPercentage?: number;
  escalationMinutes?: number;
}

export interface InviteMemberPayload {
  email: string;
  role: AssignableWorkspaceRole;
}

export interface InvitationResult {
  id: string;
  email: string;
  role: AssignableWorkspaceRole;
  expiresAt: string;
  invitationToken: string;
}

export interface AcceptInvitationResult {
  workspaceId: string;
  role: AssignableWorkspaceRole;
}

export interface CreateWebhookPayload {
  name: string;
  url: string;
  events: WebhookEvent[];
}

export interface CreatedWebhook extends WorkspaceWebhook {
  id: string;
  signingSecret: string;
  validatedAddress: string;
}

export interface SloRegionReport {
  region: string;
  checks: number;
  failedChecks: number;
  uptimePercentage: number;
  remainingErrorBudget: number;
}

export interface SloMonitorReport {
  monitorId: string;
  name: string;
  checks: number;
  failedChecks: number;
  uptimePercentage: number;
  targetPercentage: number;
  allowedFailedChecks: number;
  remainingErrorBudget: number;
  errorBudgetConsumedPercentage: number;
  regions: SloRegionReport[];
}

export interface SloReport {
  range: SloRange;
  targetPercentage: number;
  totalChecks: number;
  failedChecks: number;
  uptimePercentage: number;
  allowedFailedChecks: number;
  remainingErrorBudget: number;
  errorBudgetConsumedPercentage: number;
  monitors: SloMonitorReport[];
}
