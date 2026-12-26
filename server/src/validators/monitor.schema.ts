import { z } from 'zod';

const urlSchema = z
  .string()
  .trim()
  .url()
  .max(2048)
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  }, 'Use a valid http:// or https:// URL without embedded credentials');
const forbiddenHeaders = new Set([
  'host',
  'connection',
  'content-length',
  'transfer-encoding',
  'proxy-authorization',
  'proxy-connection',
  'keep-alive',
  'upgrade',
  'te',
  'trailer',
  'expect',
  '__proto__',
  'constructor'
]);
const headerRecord = z
  .record(z.string().min(1).max(200))
  .refine(
    (headers) => Object.keys(headers).length <= 15,
    'A maximum of 15 custom headers is allowed'
  )
  .refine(
    (headers) =>
      Object.entries(headers).every(
        ([key, value]) =>
          key.length <= 100 &&
          /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(key) &&
          !forbiddenHeaders.has(key.toLowerCase()) &&
          !/[^\t\x20-\x7e]/.test(value)
      ),
    'One or more header names or values are not allowed'
  );
const responseValidation = z
  .object({
    type: z.enum(['none', 'contains', 'json']).default('none'),
    text: z.string().max(500).default(''),
    path: z.string().max(200).default(''),
    operator: z.enum(['exists', 'equals', 'contains']).default('exists'),
    value: z.string().max(500).default('')
  })
  .strict()
  .superRefine((settings, context) => {
    if (settings.type === 'contains' && !settings.text.trim()) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['text'],
        message: 'Enter the text expected in the response body'
      });
    }
    if (settings.type === 'json' && !settings.path.trim()) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['path'],
        message: 'Enter a JSON path to validate'
      });
    }
    if (settings.type === 'json' && settings.operator !== 'exists' && !settings.value.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['value'],
        message: 'Enter the expected JSON value'
      });
    }
  })
  .default({ type: 'none', text: '', path: '', operator: 'exists', value: '' });
const notifications = z
  .object({
    emailEnabled: z.boolean().optional(),
    discordWebhook: z
      .string()
      .url()
      .max(2048)
      .refine((value) => {
        try {
          const url = new URL(value);
          return (
            url.protocol === 'https:' &&
            ['discord.com', 'discordapp.com'].includes(url.hostname) &&
            !url.username &&
            !url.password &&
            !url.port &&
            !url.search &&
            !url.hash &&
            url.pathname.startsWith('/api/webhooks/')
          );
        } catch {
          return false;
        }
      }, 'Use an official Discord webhook URL')
      .optional()
      .or(z.literal('')),
    telegramBotToken: z.string().max(300).optional().or(z.literal('')),
    telegramChatId: z.string().max(100).optional().or(z.literal(''))
  })
  .strict();
const maintenanceWindowSchema = z
  .object({
    startAt: z.string().datetime(),
    endAt: z.string().datetime(),
    label: z.string().trim().max(80).default(''),
    recurringWeekly: z.boolean().default(false)
  })
  .strict()
  .refine((w) => new Date(w.endAt) > new Date(w.startAt), 'Window end must be after start')
  .refine(
    (w) =>
      !w.recurringWeekly ||
      new Date(w.endAt).getTime() - new Date(w.startAt).getTime() < 7 * 86_400_000,
    'Recurring weekly windows must be shorter than 7 days'
  );
const tagSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{0,23}$/, 'Tags must use lowercase letters, numbers, or hyphens');
const monitorFields = {
  name: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .refine(
      (value) => !/[\u0000-\u001f\u007f]/.test(value),
      'Monitor name cannot contain control characters'
    ),
  url: urlSchema,
  checkType: z.enum(['http', 'tcp', 'dns']),
  method: z.enum(['GET', 'HEAD', 'POST']),
  requestBody: z.string().max(16384),
  tcpPort: z.number().int().min(1).max(65535).nullable(),
  dnsRecordType: z.enum(['A', 'AAAA', 'CNAME', 'TXT', 'MX']).nullable(),
  dnsExpectedValue: z.string().trim().max(255),
  failureThreshold: z.number().int().min(1).max(10),
  tags: z
    .array(tagSchema)
    .max(10)
    .refine((items) => new Set(items).size === items.length, 'Tags must be unique'),
  maintenanceWindows: z.array(maintenanceWindowSchema).max(10),
  intervalMinutes: z.union([z.literal(1), z.literal(5), z.literal(15)]),
  expectedStatus: z.number().int().min(100).max(599),
  timeoutMs: z.number().int().min(1000).max(30000),
  targetRegions: z
    .array(z.string().regex(/^[a-z0-9][a-z0-9-]{1,31}$/))
    .min(1)
    .max(10)
    .refine((items) => new Set(items).size === items.length, 'Regions must be unique'),
  isPaused: z.boolean(),
  requestHeaders: headerRecord,
  responseValidation,
  notifications
};
export const createMonitorSchema = z
  .object({
    name: monitorFields.name,
    url: monitorFields.url,
    checkType: monitorFields.checkType.default('http'),
    method: monitorFields.method.default('GET'),
    requestBody: monitorFields.requestBody.optional(),
    tcpPort: monitorFields.tcpPort.optional(),
    dnsRecordType: monitorFields.dnsRecordType.optional(),
    dnsExpectedValue: monitorFields.dnsExpectedValue.optional(),
    failureThreshold: monitorFields.failureThreshold.default(2),
    tags: monitorFields.tags.default([]),
    maintenanceWindows: monitorFields.maintenanceWindows.default([]),
    intervalMinutes: monitorFields.intervalMinutes.default(5),
    expectedStatus: monitorFields.expectedStatus.default(200),
    timeoutMs: monitorFields.timeoutMs.default(5000),
    isPaused: monitorFields.isPaused.default(false),
    targetRegions: monitorFields.targetRegions.default(['global']),
    requestHeaders: headerRecord.default({}),
    responseValidation,
    notifications: notifications.default({})
  })
  .strict();
export const updateMonitorSchema = z
  .object(monitorFields)
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one field must be supplied');
// 0 ends maintenance; the maximum is one week.
export const maintenanceSchema = z.object({ minutes: z.number().int().min(0).max(10080) }).strict();
export const bulkMonitorSchema = z
  .object({
    ids: z
      .array(z.string().regex(/^[a-f\d]{24}$/i, 'Invalid monitor ID'))
      .min(1)
      .max(500),
    action: z.enum(['pause', 'resume', 'delete', 'maintenance']),
    minutes: z.number().int().min(0).max(10080).optional()
  })
  .strict();
