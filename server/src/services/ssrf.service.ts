import dns from 'node:dns/promises';
import type { LookupAddress, LookupOptions } from 'node:dns';
import net from 'node:net';
import ipaddr from 'ipaddr.js';
import type { DnsAddressRecord, PinnedTarget } from '../types/domain.js';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'metadata.google.internal',
  'metadata.google',
  'instance-data'
]);

export type DnsAllLookup = (
  hostname: string,
  options: { all: true; verbatim: true }
) => Promise<DnsAddressRecord[]>;

export function isPublicAddress(address: string): boolean {
  if (!net.isIP(address)) return false;
  try {
    const parsed = ipaddr.process(address);
    return parsed.range() === 'unicast';
  } catch {
    return false;
  }
}

export async function resolvePublicTarget(
  inputUrl: string | URL,
  lookup: DnsAllLookup = dns.lookup as unknown as DnsAllLookup
): Promise<PinnedTarget> {
  const url = inputUrl instanceof URL ? inputUrl : new URL(inputUrl);
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Only HTTP and HTTPS targets are allowed');
  }
  if (url.username || url.password) {
    throw new Error('URLs containing credentials are not allowed');
  }
  const hostname = url.hostname
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '')
    .toLowerCase();
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local')
  ) {
    throw new Error('Target hostname is reserved and cannot be monitored');
  }

  let records: DnsAddressRecord[];
  if (net.isIP(hostname)) {
    records = [{ address: hostname, family: net.isIP(hostname) }];
  } else {
    try {
      records = await lookup(hostname, { all: true, verbatim: true });
    } catch {
      throw new Error('Target hostname could not be resolved');
    }
  }
  if (!records?.length || records.some((record) => !isPublicAddress(record.address))) {
    throw new Error('Target resolves to a private or non-public network address');
  }
  return { hostname, addresses: records, selected: records[0] };
}

type PinnedLookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number
) => void;

export function createPinnedLookup(target: PinnedTarget) {
  return (
    hostname: string,
    options: number | LookupOptions | PinnedLookupCallback,
    callback?: PinnedLookupCallback
  ): void => {
    const cb = (typeof options === 'function' ? options : callback)!;
    const opts = typeof options === 'object' && options ? options : {};
    if (hostname.toLowerCase().replace(/\.$/, '') !== target.hostname) {
      cb(new Error('Outbound hostname changed during request'), '');
      return;
    }
    if (opts.all) {
      cb(
        null,
        target.addresses.map(({ address, family }) => ({ address, family }))
      );
    } else {
      cb(null, target.selected.address, target.selected.family);
    }
  };
}

export async function assertSafeHttpUrl(inputUrl: string | URL): Promise<PinnedTarget> {
  return resolvePublicTarget(inputUrl);
}

export function assertUrlSyntaxAllowed(inputUrl: string | URL): true {
  const url = inputUrl instanceof URL ? inputUrl : new URL(inputUrl);
  const fail = (message: string): never => {
    throw Object.assign(new Error(message), { statusCode: 400 });
  };
  if (!['http:', 'https:'].includes(url.protocol)) {
    fail('Only HTTP and HTTPS targets are allowed');
  }
  if (url.username || url.password) fail('URLs containing credentials are not allowed');
  const hostname = url.hostname
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '')
    .toLowerCase();
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local')
  ) {
    fail('Target hostname is reserved and cannot be monitored');
  }
  if (net.isIP(hostname) && !isPublicAddress(hostname)) {
    fail('Target resolves to a private or non-public network address');
  }
  return true;
}
