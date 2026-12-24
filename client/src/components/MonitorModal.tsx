import { useEffect, useId, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import type {
  HttpMethod,
  Monitor,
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

interface MonitorFormState {
  name: string;
  url: string;
  method: HttpMethod;
  intervalMinutes: 1 | 5 | 15;
  expectedStatus: number;
  timeoutMs: number;
  isPaused: boolean;
  targetRegions: string[];
  requestHeadersText: string;
  responseValidation: ResponseValidation;
  notifications: NotificationFormState;
}

type ValidationErrorKey =
  | 'name'
  | 'url'
  | 'intervalMinutes'
  | 'timeoutMs'
  | 'expectedStatus'
  | 'targetRegions'
  | 'responseText'
  | 'responsePath'
  | 'responseValue'
  | 'telegram'
  | 'discordWebhook'
  | 'requestHeaders';

type ValidationErrors = Partial<Record<ValidationErrorKey, string>>;

interface MonitorModalProps {
  open: boolean;
  initialValue: Monitor | null;
  onClose: () => void;
  onSave: (payload: MonitorPayload) => void | Promise<void>;
  saving: boolean;
}

const REGIONS: readonly (readonly [string, string])[] = [
  ['global', 'Global'],
  ['us-east-1', 'US East'],
  ['eu-west-1', 'Europe West'],
  ['ap-south-1', 'India South'],
  ['ap-southeast-1', 'Asia Pacific']
];

const defaults: MonitorFormState = {
  name: '',
  url: '',
  method: 'GET',
  intervalMinutes: 5,
  expectedStatus: 200,
  timeoutMs: 5000,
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
  }
};

export default function MonitorModal({
  open,
  initialValue,
  onClose,
  onSave,
  saving
}: MonitorModalProps) {
  const titleId = useId();
  const [form, setForm] = useState<MonitorFormState>(defaults);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [advancedOpen, setAdvancedOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({
      name: initialValue?.name ?? defaults.name,
      url: initialValue?.url ?? defaults.url,
      method: initialValue?.method ?? defaults.method,
      intervalMinutes: initialValue?.intervalMinutes ?? defaults.intervalMinutes,
      expectedStatus: initialValue?.expectedStatus ?? defaults.expectedStatus,
      timeoutMs: initialValue?.timeoutMs ?? defaults.timeoutMs,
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
      }
    });
    setErrors({});
    setAdvancedOpen(Boolean(initialValue));
  }, [open, initialValue]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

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

  const handleBackdropMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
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

    const expectedStatus = Number(form.expectedStatus);
    if (!Number.isFinite(expectedStatus) || expectedStatus < 100 || expectedStatus > 599) {
      nextErrors.expectedStatus = 'Enter an HTTP status from 100 to 599.';
    }

    if (!form.targetRegions.length || form.targetRegions.length > 10) {
      nextErrors.targetRegions = 'Choose between 1 and 10 regions.';
    }

    if (form.responseValidation.type === 'contains' && !form.responseValidation.text.trim()) {
      nextErrors.responseText = 'Enter the expected response text.';
    }
    if (form.responseValidation.type === 'json' && !form.responseValidation.path.trim()) {
      nextErrors.responsePath = 'Enter a JSON path.';
    }
    if (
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
    if (form.requestHeadersText.trim() || !initialValue?.hasCustomHeaders) {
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

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length || validInterval === null) return;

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

    void onSave({
      name: form.name.trim(),
      url: form.url.trim(),
      method: form.method,
      intervalMinutes: validInterval,
      expectedStatus,
      timeoutMs,
      isPaused: Boolean(form.isPaused),
      targetRegions: form.targetRegions,
      ...(requestHeaders !== undefined ? { requestHeaders } : {}),
      responseValidation: form.responseValidation,
      notifications
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={handleBackdropMouseDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="panel my-8 w-full max-w-2xl p-6 sm:p-7"
      >
        <div className="mb-6 flex items-start justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.2em] text-sky-400">
              Monitor configuration
            </p>
            <h2 id={titleId} className="mt-2 text-xl font-semibold text-white">
              {initialValue ? 'Edit monitor' : 'Add a monitor'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Configure the endpoint, response assertion and alert channels.
            </p>
          </div>
          <button type="button" className="btn-ghost" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <Field label="Monitor name" error={errors.name}>
            <input
              className="input"
              name="name"
              value={form.name}
              onChange={(event) => updateField('name', event.target.value)}
              placeholder="Production API"
            />
          </Field>
          <Field label="Endpoint URL" error={errors.url}>
            <input
              className="input"
              name="url"
              value={form.url}
              onChange={(event) => updateField('url', event.target.value)}
              placeholder="https://api.example.com/health"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="HTTP method">
              <select
                className="input"
                name="method"
                value={form.method}
                onChange={(event) =>
                  updateField('method', event.target.value === 'HEAD' ? 'HEAD' : 'GET')
                }
              >
                <option value="GET">GET</option>
                <option value="HEAD">HEAD</option>
              </select>
            </Field>
            <Field label="Expected status" error={errors.expectedStatus}>
              <input
                className="input"
                type="number"
                name="expectedStatus"
                value={form.expectedStatus}
                onChange={(event) => updateField('expectedStatus', Number(event.target.value))}
                min="100"
                max="599"
              />
            </Field>
            <Field label="Check interval" error={errors.intervalMinutes}>
              <select
                className="input"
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
            <Field label="Timeout (ms)" error={errors.timeoutMs}>
              <input
                className="input"
                type="number"
                name="timeoutMs"
                value={form.timeoutMs}
                onChange={(event) => updateField('timeoutMs', Number(event.target.value))}
                min="1000"
                max="30000"
              />
            </Field>
          </div>
          <Field label="Monitoring regions" error={errors.targetRegions}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {REGIONS.map(([value, label]) => (
                <label
                  key={value}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                    form.targetRegions.includes(value)
                      ? 'border-sky-500/40 bg-sky-500/10 text-sky-200'
                      : 'border-slate-800 text-slate-400'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="accent-sky-500"
                    checked={form.targetRegions.includes(value)}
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
              ))}
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              Each selected region requires a dedicated worker process deployed in that region.
            </p>
          </Field>

          <button
            type="button"
            className="flex w-full items-center justify-between rounded-xl border border-slate-800 px-4 py-3 text-sm font-medium text-slate-200"
            onClick={() => setAdvancedOpen((value) => !value)}
          >
            {advancedOpen ? 'Hide advanced settings' : 'Advanced settings'}
            {advancedOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {advancedOpen && (
            <div className="space-y-5 rounded-xl border border-slate-800 bg-ink-950/60 p-4">
              <div>
                <h3 className="mb-3 text-sm font-semibold text-slate-200">Request headers</h3>
                <Field label="JSON object" error={errors.requestHeaders}>
                  <textarea
                    className="input min-h-24 font-mono text-xs"
                    value={form.requestHeadersText}
                    onChange={(event) => updateField('requestHeadersText', event.target.value)}
                    spellCheck={false}
                    placeholder={
                      initialValue?.hasCustomHeaders
                        ? 'Existing encrypted headers are saved. Enter JSON only to replace them.'
                        : '{ "Authorization": "Bearer your-token" }'
                    }
                  />
                </Field>
              </div>
              <div>
                <h3 className="mb-3 text-sm font-semibold text-slate-200">Response validation</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Assertion type">
                    <select
                      className="input"
                      value={form.responseValidation.type}
                      onChange={(event) =>
                        updateValidation('type', event.target.value as ResponseValidation['type'])
                      }
                    >
                      <option value="none">Status code only</option>
                      <option value="contains">Body contains text</option>
                      <option value="json">JSON field assertion</option>
                    </select>
                  </Field>
                  {form.responseValidation.type === 'contains' && (
                    <Field label="Expected text" error={errors.responseText}>
                      <input
                        className="input"
                        value={form.responseValidation.text}
                        onChange={(event) => updateValidation('text', event.target.value)}
                        placeholder="healthy"
                      />
                    </Field>
                  )}
                  {form.responseValidation.type === 'json' && (
                    <>
                      <Field label="JSON path" error={errors.responsePath}>
                        <input
                          className="input"
                          value={form.responseValidation.path}
                          onChange={(event) => updateValidation('path', event.target.value)}
                          placeholder="data.status"
                        />
                      </Field>
                      <Field label="Operator">
                        <select
                          className="input"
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
                        <Field label="Expected value" error={errors.responseValue}>
                          <input
                            className="input"
                            value={form.responseValidation.value}
                            onChange={(event) => updateValidation('value', event.target.value)}
                          />
                        </Field>
                      )}
                    </>
                  )}
                </div>
              </div>
              <div>
                <h3 className="mb-3 text-sm font-semibold text-slate-200">
                  Incident notifications
                </h3>
                <label className="mb-3 flex items-center gap-2 text-sm text-slate-300">
                  <input
                    type="checkbox"
                    className="accent-sky-500"
                    checked={form.notifications.emailEnabled}
                    onChange={(event) =>
                      updateNotifications({ emailEnabled: event.target.checked })
                    }
                  />
                  Email alerts (requires SMTP configuration)
                </label>
                <div className="grid gap-3">
                  <Field label="Discord webhook URL" error={errors.discordWebhook}>
                    <input
                      className="input"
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
                    />
                  </Field>
                  {initialValue?.notifications?.hasDiscordWebhook && (
                    <label className="flex items-center gap-2 text-xs text-slate-400">
                      <input
                        type="checkbox"
                        className="accent-sky-500"
                        checked={form.notifications.clearDiscordWebhook}
                        onChange={(event) =>
                          updateNotifications({ clearDiscordWebhook: event.target.checked })
                        }
                      />
                      Remove saved Discord webhook
                    </label>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Telegram bot token">
                      <input
                        className="input"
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
                    <Field label="Telegram chat ID">
                      <input
                        className="input"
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
                    <label className="mt-2 flex items-center gap-2 text-xs text-slate-400">
                      <input
                        type="checkbox"
                        className="accent-sky-500"
                        checked={form.notifications.clearTelegram}
                        onChange={(event) =>
                          updateNotifications({ clearTelegram: event.target.checked })
                        }
                      />
                      Remove saved Telegram bot configuration
                    </label>
                  )}
                  {errors.telegram && <p className="text-xs text-rose-400">{errors.telegram}</p>}
                </div>
                <p className="mt-2 text-[11px] text-slate-500">
                  Webhook and bot credentials are encrypted before being stored and are never
                  returned by the API.
                </p>
              </div>
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-800 bg-ink-950/70 p-3.5">
            <input
              type="checkbox"
              checked={form.isPaused}
              onChange={(event) => updateField('isPaused', event.target.checked)}
              className="h-4 w-4 accent-sky-500"
            />
            <span className="text-sm text-slate-300">
              {initialValue ? 'Pause this monitor' : 'Create this monitor in paused state'}
            </span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button className="btn-primary" disabled={saving}>
              {saving ? 'Saving…' : initialValue ? 'Save changes' : 'Create monitor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-slate-400">{label}</span>
      {children}
      {error && <span className="block text-xs text-rose-400">{error}</span>}
    </label>
  );
}
