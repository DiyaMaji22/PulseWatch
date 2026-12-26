export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'viewer';
export type AssignableWorkspaceRole = Exclude<WorkspaceRole, 'owner'>;
export type MonitorStatus = 'UP' | 'DOWN' | 'PENDING';
export type IncidentStatus = 'OPEN' | 'RESOLVED';
export type SslStatus = 'VALID' | 'INVALID' | 'NOT_APPLICABLE' | 'UNKNOWN';
export type HttpMethod = 'GET' | 'HEAD' | 'POST';
export type MonitorCheckType = 'http' | 'tcp' | 'dns';
export type DnsRecordType = 'A' | 'AAAA' | 'CNAME' | 'TXT' | 'MX';
export type TimeRange = '24h' | '7d' | '30d';
export type SloRange = '7d' | '30d';
export type ApiKeyScope =
  'monitors:read' | 'monitors:write' | 'incidents:write' | 'heartbeats:write';
export type WebhookEvent =
  | 'incident.opened'
  | 'incident.acknowledged'
  | 'incident.escalated'
  | 'incident.resolved'
  | 'ssl.expiring'
  | 'heartbeat.missed'
  | 'heartbeat.recovered';

export interface WorkspaceSettings {
  sloTargetPercentage: number;
  escalationMinutes: number;
}

export interface MaintenanceWindow {
  startAt: Date | string;
  endAt: Date | string;
  label?: string;
  recurringWeekly?: boolean;
}

export interface ResponseValidationConfig {
  type?: 'none' | 'contains' | 'json';
  text?: string;
  path?: string;
  operator?: 'exists' | 'equals' | 'contains';
  value?: string;
}

export interface NotificationInput {
  emailEnabled?: boolean;
  discordWebhook?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
}

export interface EncryptedNotificationConfig {
  emailEnabled?: boolean;
  discordWebhookEncrypted?: string | null;
  telegramBotTokenEncrypted?: string | null;
  telegramChatId?: string | null;
}

export interface DnsAddressRecord {
  address: string;
  family: number;
}

export interface PinnedTarget {
  hostname: string;
  addresses: DnsAddressRecord[];
  selected: DnsAddressRecord;
}

export interface SslSummary {
  status: SslStatus;
  expiresAt: Date | null;
  daysRemaining: number | null;
  issuer: string | null;
  error: string | null;
}

export interface UptimeDayBucket {
  date: string;
  totalChecks: number;
  upChecks: number;
  uptimePercentage: number | null;
  status: 'UP' | 'DEGRADED' | 'DOWN' | 'NO_DATA';
}

export interface HttpErrorLike extends Error {
  statusCode?: number;
  status?: number;
  code?: string | number;
  keyPattern?: Record<string, unknown>;
}
