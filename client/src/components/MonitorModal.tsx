import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { isLocalTargetUrl } from '../utils/isLocalTarget';
import type {
  DnsRecordType,
  HttpMethod,
  MaintenanceWindow,
  Monitor,
  MonitorCheckType,
  MonitorNotificationsInput,
  MonitorPayload,
  ResponseValidation
} from '../types';

interface NotificationFormState {
  emailEnabled: boolean;
  discordWebhook: string;
  telegramBotToken: string;
  telegramChatId: string;
  clearDiscordWebhook: boolean;
  clearTelegram: boolean;
}

interface MaintenanceWindowFormItem {
  id: string;
  label: string;
  startAt: string;
  endAt: string;
  recurringWeekly: boolean;
}

interface MonitorFormState {
  name: string;
  url: string;
  checkType: MonitorCheckType;
  method: HttpMethod;
  requestBody: string;
  clearRequestBody: boolean;
  tcpPort: string;
  dnsRecordType: DnsRecordType;
  dnsExpectedValue: string;
  intervalMinutes: 1 | 5 | 15;
  expectedStatus: number;
  timeoutMs: number;
  failureThreshold: number;
  tagsText: string;
  isPaused: boolean;
  targetRegions: string[];
  requestHeadersText: string;
  responseValidation: ResponseValidation;
  notifications: NotificationFormState;
  maintenanceWindows: MaintenanceWindowFormItem[];
}

type ValidationErrorKey =
  | 'name'
  | 'url'
  | 'requestBody'
  | 'tcpPort'
  | 'dnsExpectedValue'
  | 'intervalMinutes'
  | 'timeoutMs'
  | 'expectedStatus'
  | 'failureThreshold'
  | 'tags'
  | 'targetRegions'
  | 'responseText'
  | 'responsePath'
  | 'responseValue'
  | 'telegram'
  | 'discordWebhook'
  | 'requestHeaders'
  | 'maintenanceWindows';

type ValidationErrors = Partial<Record<ValidationErrorKey, string>>;

interface MonitorModalProps {
  open: boolean;
  initialValue: Monitor | null;
  onClose: () => void;
  onSave: (payload: MonitorPayload) => void | Promise<void>;
  saving: boolean;
  serverError?: string;
}

const REGIONS: readonly (readonly [string, string])[] = [
  ['global', 'Global'],
  ['us-east-1', 'US East'],
  ['eu-west-1', 'Europe West'],
  ['ap-south-1', 'India South'],
  ['ap-southeast-1', 'Asia Pacific']
];

const DNS_RECORD_TYPES: readonly DnsRecordType[] = ['A', 'AAAA', 'CNAME', 'TXT', 'MX'];

const selectClassName =
  'flex h-9 w-full rounded-[var(--radius)] border border-input bg-card px-3 py-1 text-sm text-foreground transition-colors focus-visible:border-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

const defaults: MonitorFormState = {
  name: '',
  url: '',
  checkType: 'http',
  method: 'GET',
  requestBody: '',
  clearRequestBody: false,
  tcpPort: '',
  dnsRecordType: 'A',
  dnsExpectedValue: '',
  intervalMinutes: 5,
  expectedStatus: 200,
  timeoutMs: 5000,
  failureThreshold: 2,
  tagsText: '',
  isPaused: false,
  targetRegions: ['global'],
  requestHeadersText: '{}',
  responseValidation: { type: 'none', text: '', path: '', operator: 'exists', value: '' },
  notifications: {
    emailEnabled: false,
    discordWebhook: '',
    telegramBotToken: '',
    telegramChatId: '',
    clearDiscordWebhook: false,
    clearTelegram: false
  },
  maintenanceWindows: []
};

function normalizeTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
}

function parseTags(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(',')) {
    const tag = normalizeTag(part);
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      result.push(tag);
    }
  }
  return result;
}

function padTwo(value: number): string {
  return String(value).padStart(2, '0');
}

function toDateTimeLocalValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${padTwo(date.getMonth() + 1)}-${padTwo(date.getDate())}T${padTwo(
    date.getHours()
  )}:${padTwo(date.getMinutes())}`;
}

function fromDateTimeLocalValue(value: string): Date | null {
  if (!value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function defaultWindowRange(): { startAt: string; endAt: string } {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  const end = new Date(start.getTime() + 60 * 60_000);
  return {
    startAt: toDateTimeLocalValue(start.toISOString()),
    endAt: toDateTimeLocalValue(end.toISOString())
  };
}

export default function MonitorModal({
  open,
  initialValue,
  onClose,
  onSave,
  saving,
  serverError
}: MonitorModalProps) {
  const idPrefix = useId();
  const windowSeqRef = useRef(0);
  const [form, setForm] = useState<MonitorFormState>(defaults);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const fieldId = (name: string) => `${idPrefix}-${name}`;

  useEffect(() => {
    if (!open) return;
    const loadedWindows: MaintenanceWindowFormItem[] = (initialValue?.maintenanceWindows ?? []).map(
      (win) => {
        windowSeqRef.current += 1;
        return {
          id: `mw-${windowSeqRef.current}`,
          label: win.label ?? '',
          startAt: toDateTimeLocalValue(win.startAt),
          endAt: toDateTimeLocalValue(win.endAt),
          recurringWeekly: Boolean(win.recurringWeekly)
        };
      }
    );

    setForm({
      name: initialValue?.name ?? defaults.name,
      url: initialValue?.url ?? defaults.url,
      checkType: initialValue?.checkType ?? defaults.checkType,
      method: initialValue?.method ?? defaults.method,
      requestBody: '',
      clearRequestBody: false,
      tcpPort:
        typeof initialValue?.tcpPort === 'number' && Number.isFinite(initialValue.tcpPort)
          ? String(initialValue.tcpPort)
          : '',
      dnsRecordType: initialValue?.dnsRecordType ?? defaults.dnsRecordType,
      dnsExpectedValue: initialValue?.dnsExpectedValue ?? defaults.dnsExpectedValue,
      intervalMinutes: initialValue?.intervalMinutes ?? defaults.intervalMinutes,
      expectedStatus: initialValue?.expectedStatus ?? defaults.expectedStatus,
      timeoutMs: initialValue?.timeoutMs ?? defaults.timeoutMs,
      failureThreshold: initialValue?.failureThreshold ?? defaults.failureThreshold,
      tagsText: (initialValue?.tags ?? []).join(', '),
      isPaused: initialValue?.isPaused ?? defaults.isPaused,
      targetRegions: initialValue?.targetRegions
        ? [...initialValue.targetRegions]
        : [...defaults.targetRegions],
      requestHeadersText: initialValue?.hasCustomHeaders
        ? ''
        : JSON.stringify(initialValue?.requestHeaders || {}, null, 2),
      responseValidation: {
        ...defaults.responseValidation,
        ...(initialValue?.responseValidation || {})
      },
      notifications: {
        ...defaults.notifications,
        emailEnabled: Boolean(initialValue?.notifications?.emailEnabled)
      },
      maintenanceWindows: loadedWindows
    });
    setErrors({});
    setAdvancedOpen(Boolean(initialValue));
  }, [open, initialValue]);

  const parsedTags = useMemo(() => parseTags(form.tagsText), [form.tagsText]);

  const updateField = <K extends keyof MonitorFormState>(key: K, value: MonitorFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const updateValidation = <K extends keyof ResponseValidation>(
    key: K,
    value: ResponseValidation[K]
  ) => {
    setForm((current) => ({
      ...current,
      responseValidation: { ...current.responseValidation, [key]: value }
    }));
  };

  const updateNotifications = (patch: Partial<NotificationFormState>) => {
    setForm((current) => ({
      ...current,
      notifications: { ...current.notifications, ...patch }
    }));
  };

  const addMaintenanceWindow = () => {
    windowSeqRef.current += 1;
    const range = defaultWindowRange();
    setForm((current) => {
      if (current.maintenanceWindows.length >= 10) return current;
      return {
        ...current,
        maintenanceWindows: [
          ...current.maintenanceWindows,
          {
            id: `mw-${windowSeqRef.current}`,
            label: '',
            startAt: range.startAt,
            endAt: range.endAt,
            recurringWeekly: false
          }
        ]
      };
    });
  };

  const updateMaintenanceWindow = (
    id: string,
    patch: Partial<Omit<MaintenanceWindowFormItem, 'id'>>
  ) => {
    setForm((current) => ({
      ...current,
      maintenanceWindows: current.maintenanceWindows.map((win) =>
        win.id === id ? { ...win, ...patch } : win
      )
    }));
  };

  const removeMaintenanceWindow = (id: string) => {
    setForm((current) => ({
      ...current,
      maintenanceWindows: current.maintenanceWindows.filter((win) => win.id !== id)
    }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: ValidationErrors = {};

    if (!form.name.trim()) nextErrors.name = 'Enter a monitor name.';
    try {
      const parsed = new URL(form.url);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        nextErrors.url = 'Use an http or https URL.';
      }
    } catch {
      nextErrors.url = 'Enter a valid URL.';
    }

    const intervalValue = Number(form.intervalMinutes);
    const validInterval: 1 | 5 | 15 | null =
      intervalValue === 1 || intervalValue === 5 || intervalValue === 15 ? intervalValue : null;
    if (validInterval === null) nextErrors.intervalMinutes = 'Choose 1, 5, or 15 minutes.';

    const timeoutMs = Number(form.timeoutMs);
    if (!Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 30000) {
      nextErrors.timeoutMs = 'Timeout must be 1,000–30,000 ms.';
    }

    const failureThreshold = Number(form.failureThreshold);
    if (!Number.isInteger(failureThreshold) || failureThreshold < 1 || failureThreshold > 10) {
      nextErrors.failureThreshold = 'Threshold must be a whole number from 1 to 10.';
    }

    const expectedStatus = Number(form.expectedStatus);
    if (
      form.checkType === 'http' &&
      (!Number.isFinite(expectedStatus) || expectedStatus < 100 || expectedStatus > 599)
    ) {
      nextErrors.expectedStatus = 'Enter an HTTP status from 100 to 599.';
    }

    if (form.checkType === 'http' && form.method === 'POST' && form.requestBody.length > 16384) {
      nextErrors.requestBody = 'Request body must be 16,384 characters or fewer.';
    }

    let tcpPort: number | null = null;
    if (form.checkType === 'tcp' && form.tcpPort.trim()) {
      const parsedPort = Number(form.tcpPort.trim());
      if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
        nextErrors.tcpPort = 'Port must be a whole number from 1 to 65535.';
      } else {
        tcpPort = parsedPort;
      }
    }

    if (form.checkType === 'dns' && form.dnsExpectedValue.trim().length > 255) {
      nextErrors.dnsExpectedValue = 'Expected DNS value must be 255 characters or fewer.';
    }

    if (parsedTags.length > 10) {
      nextErrors.tags = 'Add up to 10 tags.';
    }

    if (!form.targetRegions.length || form.targetRegions.length > 10) {
      nextErrors.targetRegions = 'Choose between 1 and 10 regions.';
    }

    if (
      form.checkType === 'http' &&
      form.responseValidation.type === 'contains' &&
      !form.responseValidation.text.trim()
    ) {
      nextErrors.responseText = 'Enter the expected response text.';
    }
    if (
      form.checkType === 'http' &&
      form.responseValidation.type === 'json' &&
      !form.responseValidation.path.trim()
    ) {
      nextErrors.responsePath = 'Enter a JSON path.';
    }
    if (
      form.checkType === 'http' &&
      form.responseValidation.type === 'json' &&
      form.responseValidation.operator !== 'exists' &&
      !form.responseValidation.value.length
    ) {
      nextErrors.responseValue = 'Enter the expected value.';
    }

    if (
      !initialValue?.notifications?.hasTelegram &&
      Boolean(form.notifications.telegramBotToken.trim()) !==
        Boolean(form.notifications.telegramChatId.trim())
    ) {
      nextErrors.telegram = 'Enter both the Telegram bot token and chat ID.';
    }

    if (form.notifications.discordWebhook.trim()) {
      try {
        const webhook = new URL(form.notifications.discordWebhook.trim());
        if (
          webhook.protocol !== 'https:' ||
          !['discord.com', 'discordapp.com'].includes(webhook.hostname) ||
          !webhook.pathname.startsWith('/api/webhooks/') ||
          webhook.username ||
          webhook.password ||
          webhook.search ||
          webhook.hash ||
          webhook.port
        ) {
          nextErrors.discordWebhook = 'Use a secure official Discord webhook URL.';
        }
      } catch {
        nextErrors.discordWebhook = 'Enter a valid Discord webhook URL.';
      }
    }

    let requestHeaders: Record<string, string> | undefined;
    if (
      form.checkType === 'http' &&
      (form.requestHeadersText.trim() || !initialValue?.hasCustomHeaders)
    ) {
      try {
        const parsed: unknown = JSON.parse(form.requestHeadersText || '{}');
        if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
          throw new Error('Invalid headers');
        }
        requestHeaders = parsed as Record<string, string>;
      } catch {
        nextErrors.requestHeaders = 'Headers must be a valid JSON object.';
      }
    }

    const maintenanceWindows: MaintenanceWindow[] = [];
    if (form.maintenanceWindows.length > 10) {
      nextErrors.maintenanceWindows = 'A maximum of 10 maintenance windows is allowed.';
    } else {
      for (const win of form.maintenanceWindows) {
        const start = fromDateTimeLocalValue(win.startAt);
        const end = fromDateTimeLocalValue(win.endAt);
        if (!start || !end) {
          nextErrors.maintenanceWindows =
            'Enter valid start and end times for every maintenance window.';
          break;
        }
        if (end.getTime() <= start.getTime()) {
          nextErrors.maintenanceWindows = 'Each maintenance window must end after it starts.';
          break;
        }
        if (win.recurringWeekly && end.getTime() - start.getTime() >= 7 * 86_400_000) {
          nextErrors.maintenanceWindows =
            'Recurring weekly maintenance windows must be shorter than 7 days.';
          break;
        }
        if (win.label.trim().length > 80) {
          nextErrors.maintenanceWindows =
            'Maintenance window labels must be 80 characters or fewer.';
          break;
        }
        maintenanceWindows.push({
          label: win.label.trim(),
          startAt: start.toISOString(),
          endAt: end.toISOString(),
          recurringWeekly: win.recurringWeekly
        });
      }
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length || validInterval === null) {
      if (
        nextErrors.requestHeaders ||
        nextErrors.responseText ||
        nextErrors.responsePath ||
        nextErrors.responseValue ||
        nextErrors.discordWebhook ||
        nextErrors.telegram ||
        nextErrors.maintenanceWindows
      ) {
        setAdvancedOpen(true);
      }
      return;
    }

    const notifications: MonitorNotificationsInput = {
      emailEnabled: Boolean(form.notifications.emailEnabled)
    };
    if (form.notifications.clearDiscordWebhook) {
      notifications.discordWebhook = '';
    } else if (form.notifications.discordWebhook.trim()) {
      notifications.discordWebhook = form.notifications.discordWebhook.trim();
    }
    if (form.notifications.clearTelegram) {
      notifications.telegramBotToken = '';
      notifications.telegramChatId = '';
    } else {
      if (form.notifications.telegramBotToken.trim()) {
        notifications.telegramBotToken = form.notifications.telegramBotToken.trim();
      }
      if (form.notifications.telegramChatId.trim()) {
        notifications.telegramChatId = form.notifications.telegramChatId.trim();
      }
    }

    const payload: MonitorPayload = {
      name: form.name.trim(),
      url: form.url.trim(),
      checkType: form.checkType,
      intervalMinutes: validInterval,
      timeoutMs,
      failureThreshold,
      tags: parsedTags,
      isPaused: Boolean(form.isPaused),
      targetRegions: form.targetRegions,
      notifications,
      maintenanceWindows
    };

    if (form.checkType === 'http') {
      payload.method = form.method;
      payload.expectedStatus = expectedStatus;
      payload.tcpPort = null;
      payload.dnsRecordType = null;
      payload.dnsExpectedValue = '';
      if (requestHeaders !== undefined) {
        payload.requestHeaders = requestHeaders;
      }
      payload.responseValidation = form.responseValidation;
      if (form.method === 'POST') {
        if (form.clearRequestBody) {
          payload.requestBody = '';
        } else if (form.requestBody.length > 0) {
          payload.requestBody = form.requestBody;
        }
      }
    } else if (form.checkType === 'tcp') {
      payload.tcpPort = tcpPort;
      payload.dnsRecordType = null;
      payload.dnsExpectedValue = '';
    } else {
      payload.tcpPort = null;
      payload.dnsRecordType = form.dnsRecordType;
      payload.dnsExpectedValue = form.dnsExpectedValue.trim();
    }

    void onSave(payload);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="p-6 sm:p-7">
        <DialogHeader className="border-b border-border pb-4 pr-8">
          <p className="editorial-kicker text-[10px]">Monitor configuration</p>
          <DialogTitle>{initialValue ? 'Edit monitor' : 'Add a monitor'}</DialogTitle>
          <DialogDescription>
            Configure the probe type, threshold, tags, schedule, and alert channels.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          {serverError && (
            <Alert variant="destructive">
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          )}
          <Field htmlFor={fieldId('name')} label="Monitor name" error={errors.name}>
            <Input
              id={fieldId('name')}
              name="name"
              value={form.name}
              onChange={(event) => updateField('name', event.target.value)}
              placeholder="Production API"
              aria-invalid={Boolean(errors.name)}
            />
          </Field>

          <Field htmlFor={fieldId('url')} label="Endpoint URL" error={errors.url}>
            <Input
              id={fieldId('url')}
              name="url"
              value={form.url}
              onChange={(event) => updateField('url', event.target.value)}
              placeholder={
                form.checkType === 'tcp'
                  ? 'https://db.example.com'
                  : form.checkType === 'dns'
                    ? 'https://example.com'
                    : 'https://api.example.com/health'
              }
              aria-invalid={Boolean(errors.url)}
            />
            {form.checkType !== 'http' && (
              <p className="text-[11px] text-muted-foreground">
                Provide an http:// or https:// URL containing the target hostname.
              </p>
            )}
            {isLocalTargetUrl(form.url) && (
              <p className="rounded-[var(--radius)] border border-border bg-secondary/40 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                {form.checkType === 'dns'
                  ? 'DNS record checks stay public-only and cannot target localhost.'
                  : 'Local machine endpoint detected (localhost / 127.0.0.1 / [::1]). Allowed only when ALLOW_LOCALHOST_TARGETS=true on your local server; LAN and cloud metadata IPs stay blocked.'}
              </p>
            )}
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor={fieldId('checkType')} label="Check type">
              <select
                id={fieldId('checkType')}
                className={selectClassName}
                name="checkType"
                value={form.checkType}
                onChange={(event) => {
                  const next = event.target.value;
                  if (next === 'http' || next === 'tcp' || next === 'dns') {
                    updateField('checkType', next);
                  }
                }}
              >
                <option value="http">HTTP / HTTPS</option>
                <option value="tcp">TCP port</option>
                <option value="dns">DNS record</option>
              </select>
            </Field>

            {form.checkType === 'http' && (
              <Field htmlFor={fieldId('method')} label="HTTP method">
                <select
                  id={fieldId('method')}
                  className={selectClassName}
                  name="method"
                  value={form.method}
                  onChange={(event) => {
                    const next = event.target.value;
                    if (next === 'GET' || next === 'HEAD' || next === 'POST') {
                      updateField('method', next);
                    }
                  }}
                >
                  <option value="GET">GET</option>
                  <option value="HEAD">HEAD</option>
                  <option value="POST">POST</option>
                </select>
              </Field>
            )}

            {form.checkType === 'tcp' && (
              <Field htmlFor={fieldId('tcpPort')} label="TCP port" error={errors.tcpPort}>
                <Input
                  id={fieldId('tcpPort')}
                  type="number"
                  name="tcpPort"
                  value={form.tcpPort}
                  onChange={(event) => updateField('tcpPort', event.target.value)}
                  min={1}
                  max={65535}
                  placeholder="Default (URL port, 80, or 443)"
                  aria-invalid={Boolean(errors.tcpPort)}
                />
              </Field>
            )}

            {form.checkType === 'dns' && (
              <Field htmlFor={fieldId('dnsRecordType')} label="DNS record type">
                <select
                  id={fieldId('dnsRecordType')}
                  className={selectClassName}
                  name="dnsRecordType"
                  value={form.dnsRecordType}
                  onChange={(event) => {
                    const next = event.target.value as DnsRecordType;
                    if (DNS_RECORD_TYPES.includes(next)) {
                      updateField('dnsRecordType', next);
                    }
                  }}
                >
                  {DNS_RECORD_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>

          {form.checkType === 'dns' && (
            <Field
              htmlFor={fieldId('dnsExpectedValue')}
              label="Expected DNS value (optional)"
              error={errors.dnsExpectedValue}
            >
              <Input
                id={fieldId('dnsExpectedValue')}
                name="dnsExpectedValue"
                value={form.dnsExpectedValue}
                onChange={(event) => updateField('dnsExpectedValue', event.target.value)}
                maxLength={255}
                placeholder="93.184.216.34 or target.example.com"
                aria-invalid={Boolean(errors.dnsExpectedValue)}
              />
            </Field>
          )}

          {form.checkType === 'http' && form.method === 'POST' && (
            <div className="space-y-2">
              <Field
                htmlFor={fieldId('requestBody')}
                label="Request body"
                error={errors.requestBody}
              >
                <Textarea
                  id={fieldId('requestBody')}
                  name="requestBody"
                  className="min-h-24 font-mono text-xs"
                  value={form.requestBody}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      requestBody: event.target.value,
                      clearRequestBody: false
                    }))
                  }
                  spellCheck={false}
                  maxLength={16384}
                  placeholder={
                    initialValue?.hasRequestBody
                      ? 'Leave blank to keep stored request body'
                      : '{ "ping": true }'
                  }
                  aria-invalid={Boolean(errors.requestBody)}
                />
              </Field>
              {initialValue?.hasRequestBody && (
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {form.clearRequestBody
                      ? 'Stored request body will be cleared on save.'
                      : 'Encrypted request body is stored on the server.'}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        requestBody: '',
                        clearRequestBody: !current.clearRequestBody
                      }))
                    }
                  >
                    {form.clearRequestBody ? 'Keep body' : 'Clear body'}
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {form.checkType === 'http' && (
              <Field
                htmlFor={fieldId('expectedStatus')}
                label="Expected status"
                error={errors.expectedStatus}
              >
                <Input
                  id={fieldId('expectedStatus')}
                  type="number"
                  name="expectedStatus"
                  value={form.expectedStatus}
                  onChange={(event) => updateField('expectedStatus', Number(event.target.value))}
                  min="100"
                  max="599"
                  aria-invalid={Boolean(errors.expectedStatus)}
                />
              </Field>
            )}
            <Field
              htmlFor={fieldId('intervalMinutes')}
              label="Check interval"
              error={errors.intervalMinutes}
            >
              <select
                id={fieldId('intervalMinutes')}
                className={selectClassName}
                name="intervalMinutes"
                value={form.intervalMinutes}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  if (next === 1 || next === 5 || next === 15) {
                    updateField('intervalMinutes', next);
                  }
                }}
              >
                <option value={1}>Every minute</option>
                <option value={5}>Every 5 minutes</option>
                <option value={15}>Every 15 minutes</option>
              </select>
            </Field>
            <Field htmlFor={fieldId('timeoutMs')} label="Timeout (ms)" error={errors.timeoutMs}>
              <Input
                id={fieldId('timeoutMs')}
                type="number"
                name="timeoutMs"
                value={form.timeoutMs}
                onChange={(event) => updateField('timeoutMs', Number(event.target.value))}
                min="1000"
                max="30000"
                aria-invalid={Boolean(errors.timeoutMs)}
              />
            </Field>
            <Field
              htmlFor={fieldId('failureThreshold')}
              label="Failure threshold"
              error={errors.failureThreshold}
            >
              <Input
                id={fieldId('failureThreshold')}
                type="number"
                name="failureThreshold"
                value={form.failureThreshold}
                onChange={(event) => updateField('failureThreshold', Number(event.target.value))}
                min={1}
                max={10}
                step={1}
                aria-invalid={Boolean(errors.failureThreshold)}
              />
            </Field>
          </div>

          <div className="space-y-2">
            <Field htmlFor={fieldId('tags')} label="Tags (comma-separated)" error={errors.tags}>
              <Input
                id={fieldId('tags')}
                name="tags"
                value={form.tagsText}
                onChange={(event) => updateField('tagsText', event.target.value)}
                placeholder="prod, api, payments"
                aria-invalid={Boolean(errors.tags)}
              />
            </Field>
            {parsedTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5" aria-label="Tag preview">
                {parsedTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-[var(--radius)] border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">
              Lowercase letters, numbers, and hyphens. Up to 10 tags.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              Monitoring regions
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {REGIONS.map(([value, label]) => {
                const selected = form.targetRegions.includes(value);
                return (
                  <label
                    key={value}
                    className={cn(
                      'flex cursor-pointer items-center gap-2 rounded-[var(--radius)] border px-3 py-2 text-xs transition-colors',
                      selected
                        ? 'border-foreground bg-secondary font-medium text-foreground'
                        : 'border-border bg-card text-muted-foreground hover:border-foreground/40 hover:text-foreground'
                    )}
                  >
                    <input
                      type="checkbox"
                      className="accent-foreground"
                      checked={selected}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          targetRegions: event.target.checked
                            ? [...current.targetRegions, value]
                            : current.targetRegions.filter((region) => region !== value)
                        }))
                      }
                    />
                    {label}
                  </label>
                );
              })}
            </div>
            {errors.targetRegions && (
              <p className="text-xs text-destructive">{errors.targetRegions}</p>
            )}
            <p className="text-[11px] text-muted-foreground">
              Each selected region requires a dedicated worker process deployed in that region.
            </p>
          </div>

          <button
            type="button"
            className="flex w-full items-center justify-between rounded-[var(--radius)] border border-border bg-secondary/40 px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:border-foreground/50 hover:bg-secondary/70"
            onClick={() => setAdvancedOpen((value) => !value)}
          >
            {advancedOpen ? 'Hide advanced settings' : 'Advanced settings'}
            {advancedOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {advancedOpen && (
            <div className="space-y-5 rounded-[var(--radius)] border border-border bg-secondary/40 p-4">
              {form.checkType === 'http' && (
                <>
                  <div>
                    <h3 className="mb-3 font-serif text-base font-semibold text-foreground">
                      Request headers
                    </h3>
                    <Field
                      htmlFor={fieldId('requestHeaders')}
                      label="JSON object"
                      error={errors.requestHeaders}
                    >
                      <Textarea
                        id={fieldId('requestHeaders')}
                        className="min-h-24 font-mono text-xs"
                        value={form.requestHeadersText}
                        onChange={(event) => updateField('requestHeadersText', event.target.value)}
                        spellCheck={false}
                        placeholder={
                          initialValue?.hasCustomHeaders
                            ? 'Existing encrypted headers are saved. Enter JSON only to replace them.'
                            : '{ "Authorization": "Bearer your-token" }'
                        }
                        aria-invalid={Boolean(errors.requestHeaders)}
                      />
                    </Field>
                  </div>
                  <div className="border-t border-border pt-4">
                    <h3 className="mb-3 font-serif text-base font-semibold text-foreground">
                      Response validation
                    </h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field htmlFor={fieldId('assertionType')} label="Assertion type">
                        <select
                          id={fieldId('assertionType')}
                          className={selectClassName}
                          value={form.responseValidation.type}
                          onChange={(event) =>
                            updateValidation(
                              'type',
                              event.target.value as ResponseValidation['type']
                            )
                          }
                        >
                          <option value="none">Status code only</option>
                          <option value="contains">Body contains text</option>
                          <option value="json">JSON field assertion</option>
                        </select>
                      </Field>
                      {form.responseValidation.type === 'contains' && (
                        <Field
                          htmlFor={fieldId('responseText')}
                          label="Expected text"
                          error={errors.responseText}
                        >
                          <Input
                            id={fieldId('responseText')}
                            value={form.responseValidation.text}
                            onChange={(event) => updateValidation('text', event.target.value)}
                            placeholder="healthy"
                            aria-invalid={Boolean(errors.responseText)}
                          />
                        </Field>
                      )}
                      {form.responseValidation.type === 'json' && (
                        <>
                          <Field
                            htmlFor={fieldId('responsePath')}
                            label="JSON path"
                            error={errors.responsePath}
                          >
                            <Input
                              id={fieldId('responsePath')}
                              value={form.responseValidation.path}
                              onChange={(event) => updateValidation('path', event.target.value)}
                              placeholder="data.status"
                              aria-invalid={Boolean(errors.responsePath)}
                            />
                          </Field>
                          <Field htmlFor={fieldId('responseOperator')} label="Operator">
                            <select
                              id={fieldId('responseOperator')}
                              className={selectClassName}
                              value={form.responseValidation.operator}
                              onChange={(event) =>
                                updateValidation(
                                  'operator',
                                  event.target.value as ResponseValidation['operator']
                                )
                              }
                            >
                              <option value="exists">Exists</option>
                              <option value="equals">Equals</option>
                              <option value="contains">Contains text</option>
                            </select>
                          </Field>
                          {form.responseValidation.operator !== 'exists' && (
                            <Field
                              htmlFor={fieldId('responseValue')}
                              label="Expected value"
                              error={errors.responseValue}
                            >
                              <Input
                                id={fieldId('responseValue')}
                                value={form.responseValidation.value}
                                onChange={(event) => updateValidation('value', event.target.value)}
                                aria-invalid={Boolean(errors.responseValue)}
                              />
                            </Field>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </>
              )}

              <div className={cn(form.checkType === 'http' && 'border-t border-border pt-4')}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-serif text-base font-semibold text-foreground">
                      Maintenance windows
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Silence incident alerts during planned downtime (local time).
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={form.maintenanceWindows.length >= 10}
                    onClick={addMaintenanceWindow}
                  >
                    <Plus size={13} /> Add window
                  </Button>
                </div>

                {form.maintenanceWindows.length === 0 ? (
                  <p className="rounded-[var(--radius)] border border-dashed border-border bg-card/60 px-3 py-2.5 text-xs text-muted-foreground">
                    No scheduled maintenance windows.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {form.maintenanceWindows.map((win, index) => (
                      <div
                        key={win.id}
                        className="space-y-2.5 rounded-[var(--radius)] border border-border bg-card p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <Field
                              htmlFor={fieldId(`mw-label-${index}`)}
                              label={`Window ${index + 1} label`}
                            >
                              <Input
                                id={fieldId(`mw-label-${index}`)}
                                value={win.label}
                                maxLength={80}
                                onChange={(event) =>
                                  updateMaintenanceWindow(win.id, { label: event.target.value })
                                }
                                placeholder="Weekly backup"
                              />
                            </Field>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="mt-6 h-8 w-8 shrink-0 hover:bg-destructive/10 hover:text-destructive"
                            aria-label="Remove maintenance window"
                            onClick={() => removeMaintenanceWindow(win.id)}
                          >
                            <Trash2 size={14} />
                          </Button>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field htmlFor={fieldId(`mw-start-${index}`)} label="Starts">
                            <Input
                              id={fieldId(`mw-start-${index}`)}
                              type="datetime-local"
                              value={win.startAt}
                              onChange={(event) =>
                                updateMaintenanceWindow(win.id, { startAt: event.target.value })
                              }
                            />
                          </Field>
                          <Field htmlFor={fieldId(`mw-end-${index}`)} label="Ends">
                            <Input
                              id={fieldId(`mw-end-${index}`)}
                              type="datetime-local"
                              value={win.endAt}
                              onChange={(event) =>
                                updateMaintenanceWindow(win.id, { endAt: event.target.value })
                              }
                            />
                          </Field>
                        </div>
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                          <input
                            type="checkbox"
                            className="accent-foreground"
                            checked={win.recurringWeekly}
                            onChange={(event) =>
                              updateMaintenanceWindow(win.id, {
                                recurringWeekly: event.target.checked
                              })
                            }
                          />
                          Recurring weekly
                        </label>
                      </div>
                    ))}
                  </div>
                )}
                {errors.maintenanceWindows && (
                  <p className="mt-2 text-xs text-destructive">{errors.maintenanceWindows}</p>
                )}
              </div>

              <div className="border-t border-border pt-4">
                <h3 className="mb-3 font-serif text-base font-semibold text-foreground">
                  Incident notifications
                </h3>
                <label className="mb-3 flex cursor-pointer items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    className="accent-foreground"
                    checked={form.notifications.emailEnabled}
                    onChange={(event) =>
                      updateNotifications({ emailEnabled: event.target.checked })
                    }
                  />
                  Email alerts (requires SMTP configuration)
                </label>
                <div className="grid gap-3">
                  <Field
                    htmlFor={fieldId('discordWebhook')}
                    label="Discord webhook URL"
                    error={errors.discordWebhook}
                  >
                    <Input
                      id={fieldId('discordWebhook')}
                      value={form.notifications.discordWebhook}
                      onChange={(event) =>
                        updateNotifications({
                          discordWebhook: event.target.value,
                          clearDiscordWebhook: false
                        })
                      }
                      placeholder={
                        initialValue?.notifications?.hasDiscordWebhook
                          ? 'Saved webhook configured — enter to replace'
                          : 'https://discord.com/api/webhooks/…'
                      }
                      aria-invalid={Boolean(errors.discordWebhook)}
                    />
                  </Field>
                  {initialValue?.notifications?.hasDiscordWebhook && (
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        className="accent-foreground"
                        checked={form.notifications.clearDiscordWebhook}
                        onChange={(event) =>
                          updateNotifications({ clearDiscordWebhook: event.target.checked })
                        }
                      />
                      Remove saved Discord webhook
                    </label>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field htmlFor={fieldId('telegramBotToken')} label="Telegram bot token">
                      <Input
                        id={fieldId('telegramBotToken')}
                        value={form.notifications.telegramBotToken}
                        onChange={(event) =>
                          updateNotifications({
                            telegramBotToken: event.target.value,
                            clearTelegram: false
                          })
                        }
                        placeholder={
                          initialValue?.notifications?.hasTelegram
                            ? 'Saved bot configured — enter to replace'
                            : 'Bot token'
                        }
                      />
                    </Field>
                    <Field htmlFor={fieldId('telegramChatId')} label="Telegram chat ID">
                      <Input
                        id={fieldId('telegramChatId')}
                        value={form.notifications.telegramChatId}
                        onChange={(event) =>
                          updateNotifications({
                            telegramChatId: event.target.value,
                            clearTelegram: false
                          })
                        }
                        placeholder="Chat ID"
                      />
                    </Field>
                  </div>
                  {initialValue?.notifications?.hasTelegram && (
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        className="accent-foreground"
                        checked={form.notifications.clearTelegram}
                        onChange={(event) =>
                          updateNotifications({ clearTelegram: event.target.checked })
                        }
                      />
                      Remove saved Telegram bot configuration
                    </label>
                  )}
                  {errors.telegram && <p className="text-xs text-destructive">{errors.telegram}</p>}
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Webhook and bot credentials are encrypted before being stored and are never
                  returned by the API.
                </p>
              </div>
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-3 rounded-[var(--radius)] border border-border bg-secondary/25 p-3.5 transition-colors hover:border-foreground/40">
            <input
              type="checkbox"
              checked={form.isPaused}
              onChange={(event) => updateField('isPaused', event.target.checked)}
              className="h-4 w-4 accent-foreground"
            />
            <span className="text-sm text-foreground">
              {initialValue ? 'Pause this monitor' : 'Create this monitor in paused state'}
            </span>
          </label>

          <DialogFooter className="border-t border-border pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : initialValue ? 'Save changes' : 'Create monitor'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  htmlFor,
  label,
  error,
  children
}: {
  htmlFor: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="block">
        {label}
      </Label>
      {children}
      {error && <span className="block text-xs text-destructive">{error}</span>}
    </div>
  );
}
