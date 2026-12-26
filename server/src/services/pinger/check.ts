// Runs one check and records its outcome.
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { performance } from 'node:perf_hooks';
import axios from 'axios';
import { env } from '../../config/env.js';
import CheckLog from '../../models/CheckLog.js';
import Incident from '../../models/Incident.js';
import Monitor from '../../models/Monitor.js';
import type {
  DnsRecordType,
  HttpMethod,
  MaintenanceWindow,
  MonitorCheckType,
  ResponseValidationConfig,
  SslSummary
} from '../../types/domain.js';
import { isMonitorInMaintenance } from '../../utils/maintenance.js';
import { sendMonitorAlert } from '../alert.service.js';
import { decryptSecret } from '../crypto.service.js';
import { publishWorkspaceEvent } from '../events.service.js';
import { validateResponseBody } from '../response-validation.service.js';
import { inspectTlsCertificate } from '../ssl.service.js';
import {
  assertUrlSyntaxAllowed,
  createPinnedLookup,
  resolvePublicTarget
} from '../ssrf.service.js';
import { dispatchWorkspaceWebhook } from '../webhook.service.js';
import { describeRequestError } from './errors.js';
import { monitorHeaders, withTimeout } from './request.js';

interface MonitorCheckTarget {
  _id: unknown;
  workspaceId?: unknown;
  url: string;
  checkType?: MonitorCheckType;
  method?: HttpMethod;
  requestBodyEncrypted?: string | null;
  tcpPort?: number | null;
  dnsRecordType?: DnsRecordType | null;
  dnsExpectedValue?: string | null;
  failureThreshold?: number | null;
  expectedStatus?: number;
  timeoutMs?: number;
  maintenanceUntil?: Date | string | null;
  maintenanceWindows?: MaintenanceWindow[] | null;
  responseValidation?: ResponseValidationConfig | null;
  requestHeadersEncrypted?: string | null;
  requestHeaders?: Map<string, string> | Record<string, string> | null;
}

function tcpProbe(address: string, port: number, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const socket = net.createConnection({ host: address, port });
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.destroy();
      if (err) reject(err);
      else resolve();
    };
    socket.setTimeout(Math.max(1, timeoutMs));
    socket.once('connect', () => finish());
    socket.once('timeout', () =>
      finish(Object.assign(new Error('Request timed out'), { code: 'ETIMEDOUT' }))
    );
    socket.once('error', (error) => finish(error));
  });
}

function normalizeDnsRecords(recordType: DnsRecordType, records: unknown): string[] {
  if (!Array.isArray(records)) return [];
  if (recordType === 'MX') {
    return records
      .map((entry) =>
        entry && typeof entry === 'object' && 'exchange' in entry
          ? String((entry as { exchange: unknown }).exchange)
          : ''
      )
      .filter(Boolean);
  }
  if (recordType === 'TXT') {
    return records
      .map((entry) => (Array.isArray(entry) ? entry.join('') : String(entry ?? '')))
      .filter(Boolean);
  }
  return records.map((entry) => String(entry ?? '')).filter(Boolean);
}

interface ErrorWithCode {
  code?: string | number;
  message?: string;
  name?: string;
}

function webhookErrorLabel(error: unknown): string {
  const details = error as ErrorWithCode | null | undefined;
  return String(details?.code || details?.name || 'unknown error');
}

export async function pingMonitor(
  monitor: MonitorCheckTarget,
  { region = 'global' }: { region?: string } = {}
) {
  const started = performance.now();
  const checkType: MonitorCheckType = monitor.checkType || 'http';
  const checkTimeoutMs = Math.max(1000, Math.min(30000, Number(monitor.timeoutMs) || 5000));
  const remainingTimeout = () => checkTimeoutMs - (performance.now() - started);
  let statusCode: number | null = null;
  let errorMessage: string | null = null;
  let isUp = false;
  const usesHttps =
    checkType === 'http' &&
    (() => {
      try {
        return new URL(monitor.url).protocol === 'https:';
      } catch {
        return false;
      }
    })();
  let ssl: SslSummary = {
    status: usesHttps ? 'UNKNOWN' : 'NOT_APPLICABLE',
    expiresAt: null,
    daysRemaining: null,
    issuer: null,
    error: null
  };

  try {
    if (checkType === 'tcp') {
      const target = await withTimeout(
        resolvePublicTarget(monitor.url, undefined, {
          allowLoopback: env.ALLOW_LOCALHOST_TARGETS
        }),
        checkTimeoutMs
      );
      const url = new URL(monitor.url);
      const port = monitor.tcpPort || Number(url.port) || (url.protocol === 'http:' ? 80 : 443);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('Invalid TCP port');
      }
      if (remainingTimeout() <= 0) {
        throw Object.assign(new Error('Request timed out'), { code: 'ETIMEDOUT' });
      }
      await tcpProbe(target.selected.address, port, remainingTimeout());
      isUp = true;
    } else if (checkType === 'dns') {
      assertUrlSyntaxAllowed(monitor.url);
      const url = new URL(monitor.url);
      const hostname = url.hostname
        .replace(/^\[|\]$/g, '')
        .replace(/\.$/, '')
        .toLowerCase();
      if (net.isIP(hostname)) {
        throw new Error('DNS checks require a domain name, not an IP address');
      }
      const recordType: DnsRecordType = monitor.dnsRecordType || 'A';
      if (remainingTimeout() <= 0) {
        throw Object.assign(new Error('Request timed out'), { code: 'ETIMEDOUT' });
      }
      const records = await withTimeout(
        dns.resolve(hostname, recordType),
        Math.max(1, remainingTimeout())
      );
      const values = normalizeDnsRecords(recordType, records);
      const expected = (monitor.dnsExpectedValue || '').trim();
      if (values.length === 0) {
        isUp = false;
        errorMessage = `No ${recordType} records returned for ${hostname}`;
      } else if (expected) {
        const expectedLower = expected.toLowerCase();
        const matched = values.some((value) => {
          const valueLower = value.toLowerCase();
          return valueLower === expectedLower || valueLower.includes(expectedLower);
        });
        if (matched) {
          isUp = true;
        } else {
          isUp = false;
          errorMessage = `DNS ${recordType} record did not match expected value "${expected}"`;
        }
      } else {
        isUp = true;
      }
    } else {
      const target = await withTimeout(
        resolvePublicTarget(monitor.url, undefined, {
          allowLoopback: env.ALLOW_LOCALHOST_TARGETS
        }),
        checkTimeoutMs
      );
      const lookup = createPinnedLookup(target);
      const url = new URL(monitor.url);

      if (url.protocol === 'https:') {
        ssl = await inspectTlsCertificate(
          url,
          target,
          Math.max(1, Math.min(remainingTimeout(), 8000))
        );
        if (ssl.status === 'INVALID') {
          throw Object.assign(new Error(ssl.error || 'TLS certificate validation failed'), {
            code: 'ERR_CERT_AUTHORITY_INVALID'
          });
        }
      }

      if (remainingTimeout() <= 0) {
        throw Object.assign(new Error('Request timed out'), { code: 'ETIMEDOUT' });
      }

      const method: HttpMethod = monitor.method || 'GET';
      const headers: Record<string, string> = {
        'User-Agent': env.PING_USER_AGENT,
        Accept: 'application/json, text/plain, */*',
        ...monitorHeaders(monitor)
      };
      let requestData: string | undefined;
      if (method === 'POST' && monitor.requestBodyEncrypted) {
        let decrypted: string | null = null;
        try {
          decrypted = decryptSecret(monitor.requestBodyEncrypted);
        } catch {
          throw new Error('Stored request body could not be decrypted');
        }
        if (decrypted) {
          requestData = decrypted;
          const hasContentType = Object.keys(headers).some(
            (key) => key.toLowerCase() === 'content-type'
          );
          if (!hasContentType) {
            try {
              JSON.parse(decrypted);
              headers['Content-Type'] = 'application/json';
            } catch {
              headers['Content-Type'] = 'text/plain; charset=utf-8';
            }
          }
        }
      }

      const response = await axios.request<string>({
        url: monitor.url,
        method,
        ...(requestData !== undefined ? { data: requestData } : {}),
        timeout: Math.max(1, remainingTimeout()),
        validateStatus: () => true,
        responseType: 'text',
        transformResponse: [(data: unknown) => data],
        maxContentLength: 1024 * 1024,
        maxBodyLength: 1024 * 1024,
        maxRedirects: 0,
        proxy: false,
        httpAgent: new http.Agent({ keepAlive: false, lookup }),
        httpsAgent: new https.Agent({ keepAlive: false, lookup, rejectUnauthorized: true }),
        headers
      });
      statusCode = response.status;
      isUp = statusCode === (monitor.expectedStatus ?? 200);
      if (!isUp) {
        errorMessage = `Expected HTTP ${monitor.expectedStatus ?? 200}, got ${statusCode}`;
      } else {
        const validation = validateResponseBody(response.data, monitor.responseValidation || {});
        if (!validation.valid) {
          isUp = false;
          errorMessage = validation.message;
        }
      }
    }
  } catch (error) {
    const err = (error || {}) as ErrorWithCode;
    const code = typeof err.code === 'string' ? err.code : '';
    errorMessage =
      err.message?.includes('could not be resolved') || code === 'ENOTFOUND' || code === 'EAI_AGAIN'
        ? 'DNS lookup failed'
        : err.message?.startsWith('Target') ||
            err.message?.startsWith('Only HTTP') ||
            err.message?.startsWith('URL')
          ? `Target blocked: ${err.message}`
          : describeRequestError(error);
    if (code.startsWith('ERR_CERT')) {
      ssl.status = 'INVALID';
      ssl.error = errorMessage;
    } else if (ssl.status === 'UNKNOWN' && usesHttps) {
      ssl.error = errorMessage;
    }
  }

  // Measure the complete outbound check, including pinned DNS and TLS inspection.
  const responseTimeMs = Math.max(0, Math.round((performance.now() - started) * 100) / 100);
  const checkedAt = new Date();
  const inMaintenance = isMonitorInMaintenance(monitor, checkedAt);
  const log = await CheckLog.create({
    monitorId: monitor._id,
    region,
    statusCode,
    inMaintenance,
    responseTimeMs,
    isUp,
    errorMessage: errorMessage ? errorMessage.slice(0, 1000) : null,
    checkedAt,
    sslStatus: ssl.status,
    sslExpiresAt: ssl.expiresAt || null,
    sslDaysRemaining: ssl.daysRemaining ?? null
  });

  const regionEntry = {
    region,
    status: isUp ? 'UP' : 'DOWN',
    consecutiveFailures: isUp ? 0 : 1,
    lastCheckedAt: checkedAt,
    responseTimeMs
  };
  const updatePipeline = [
    {
      $set: {
        regionalStatuses: {
          $let: {
            vars: {
              current: { $ifNull: ['$regionalStatuses', []] },
              existing: {
                $first: {
                  $filter: {
                    input: { $ifNull: ['$regionalStatuses', []] },
                    as: 'entry',
                    cond: { $eq: ['$$entry.region', region] }
                  }
                }
              }
            },
            in: {
              $let: {
                vars: {
                  next: {
                    $mergeObjects: [
                      regionEntry,
                      {
                        consecutiveFailures: isUp
                          ? 0
                          : { $add: [{ $ifNull: ['$$existing.consecutiveFailures', 0] }, 1] }
                      }
                    ]
                  }
                },
                in: {
                  $cond: [
                    { $in: [region, '$$current.region'] },
                    {
                      $map: {
                        input: '$$current',
                        as: 'entry',
                        in: { $cond: [{ $eq: ['$$entry.region', region] }, '$$next', '$$entry'] }
                      }
                    },
                    { $concatArrays: ['$$current', ['$$next']] }
                  ]
                }
              }
            }
          }
        },
        lastCheckedAt: checkedAt,
        'ssl.status': ssl.status,
        'ssl.expiresAt': ssl.expiresAt || null,
        'ssl.daysRemaining': ssl.daysRemaining ?? null,
        'ssl.issuer': ssl.issuer || null,
        'ssl.error': ssl.error || null,
        'ssl.checkedAt': checkedAt
      }
    },
    {
      $set: {
        status: {
          $let: {
            vars: {
              states: {
                $map: {
                  input: { $ifNull: ['$targetRegions', ['global']] },
                  as: 'targetRegion',
                  in: {
                    $let: {
                      vars: {
                        entry: {
                          $first: {
                            $filter: {
                              input: '$regionalStatuses',
                              as: 'state',
                              cond: { $eq: ['$$state.region', '$$targetRegion'] }
                            }
                          }
                        }
                      },
                      in: { $ifNull: ['$$entry.status', 'PENDING'] }
                    }
                  }
                }
              }
            },
            in: {
              $cond: [
                { $in: ['DOWN', '$$states'] },
                'DOWN',
                {
                  $cond: [
                    {
                      $allElementsTrue: {
                        $map: {
                          input: '$$states',
                          as: 'state',
                          in: { $eq: ['$$state', 'UP'] }
                        }
                      }
                    },
                    'UP',
                    'PENDING'
                  ]
                }
              ]
            }
          }
        },
        consecutiveFailures: {
          $let: {
            vars: { primary: { $arrayElemAt: [{ $ifNull: ['$targetRegions', ['global']] }, 0] } },
            in: {
              $let: {
                vars: {
                  entry: {
                    $first: {
                      $filter: {
                        input: '$regionalStatuses',
                        as: 'state',
                        cond: { $eq: ['$$state.region', '$$primary'] }
                      }
                    }
                  }
                },
                in: { $ifNull: ['$$entry.consecutiveFailures', 0] }
              }
            }
          }
        }
      }
    }
  ];
  const updatedMonitor = await Monitor.findByIdAndUpdate(monitor._id, updatePipeline, {
    new: true
  });
  const regionalStatuses = (updatedMonitor?.regionalStatuses || []) as Array<{
    region: string;
    consecutiveFailures?: number;
  }>;
  const consecutiveFailures =
    regionalStatuses.find((entry) => entry.region === region)?.consecutiveFailures || 0;
  const updatedInMaintenance = isMonitorInMaintenance(updatedMonitor, checkedAt);
  const threshold = Math.max(
    1,
    Math.min(10, Number(updatedMonitor?.failureThreshold ?? monitor.failureThreshold) || 2)
  );

  if (!isUp && consecutiveFailures >= threshold && !updatedInMaintenance) {
    const existing = await Incident.findOne({ monitorId: monitor._id, region, status: 'OPEN' });
    if (!existing) {
      try {
        const cause = (errorMessage || 'Health check failed').slice(0, 500);
        const incident = await Incident.create({
          monitorId: monitor._id,
          region,
          cause,
          startedAt: checkedAt
        });
        publishWorkspaceEvent(monitor.workspaceId, 'incident.opened', {
          monitorId: String(monitor._id),
          incidentId: String(incident._id),
          region,
          cause,
          startedAt: checkedAt
        });
        void sendMonitorAlert(monitor._id, 'DOWN', `${region}: ${cause}`);
        void Promise.resolve(
          dispatchWorkspaceWebhook(monitor.workspaceId, 'incident.opened', {
            monitorId: String(monitor._id),
            incidentId: String(incident._id),
            region,
            cause,
            startedAt: checkedAt
          })
        ).catch((error: unknown) => {
          console.error('PulseWatch incident.opened webhook failed:', webhookErrorLabel(error));
        });
      } catch (error) {
        if ((error as ErrorWithCode | null)?.code !== 11000) throw error;
      }
    }
  } else if (isUp) {
    const resolved = await Incident.findOneAndUpdate(
      { monitorId: monitor._id, region, status: 'OPEN' },
      { $set: { status: 'RESOLVED', resolvedAt: checkedAt } },
      { new: true }
    );
    if (resolved) {
      publishWorkspaceEvent(monitor.workspaceId, 'incident.resolved', {
        monitorId: String(monitor._id),
        incidentId: String(resolved._id),
        region,
        resolvedAt: checkedAt
      });
      void sendMonitorAlert(monitor._id, 'RECOVERED');
      void Promise.resolve(
        dispatchWorkspaceWebhook(monitor.workspaceId, 'incident.resolved', {
          monitorId: String(monitor._id),
          incidentId: String(resolved._id),
          region,
          resolvedAt: checkedAt
        })
      ).catch((error: unknown) => {
        console.error('PulseWatch incident.resolved webhook failed:', webhookErrorLabel(error));
      });
    }
  }

  if (
    ssl.status === 'VALID' &&
    ssl.daysRemaining !== null &&
    ssl.daysRemaining !== undefined &&
    Number.isFinite(ssl.daysRemaining) &&
    ssl.daysRemaining >= 0 &&
    ssl.daysRemaining <= 14
  ) {
    const utcDayStart = new Date(
      Date.UTC(checkedAt.getUTCFullYear(), checkedAt.getUTCMonth(), checkedAt.getUTCDate())
    );
    const claimed = await Monitor.findOneAndUpdate(
      {
        _id: monitor._id,
        $or: [{ 'ssl.lastExpiryAlertAt': null }, { 'ssl.lastExpiryAlertAt': { $lt: utcDayStart } }]
      },
      { $set: { 'ssl.lastExpiryAlertAt': checkedAt } },
      { new: true }
    );
    if (claimed) {
      void sendMonitorAlert(
        monitor._id,
        'SSL_EXPIRING',
        `${ssl.daysRemaining} days remain on the TLS certificate`
      );
      void Promise.resolve(
        dispatchWorkspaceWebhook(monitor.workspaceId, 'ssl.expiring', {
          monitorId: String(monitor._id),
          region,
          daysRemaining: ssl.daysRemaining,
          expiresAt: ssl.expiresAt
        })
      ).catch((error: unknown) => {
        console.error('PulseWatch ssl.expiring webhook failed:', webhookErrorLabel(error));
      });
    }
  }

  publishWorkspaceEvent(monitor.workspaceId, 'monitor.checked', {
    monitorId: String(monitor._id),
    status: updatedMonitor?.status,
    region,
    isUp,
    responseTimeMs,
    checkedAt
  });

  return { log, monitor: updatedMonitor };
}
