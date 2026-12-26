export function isLocalTargetUrl(rawUrl?: string | null): boolean {
  if (!rawUrl?.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const hostname = parsed.hostname
      .replace(/^\[|\]$/g, '')
      .replace(/\.$/, '')
      .toLowerCase();
    if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname === '::1') {
      return true;
    }
    const ipv4 = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
    if (!ipv4) return false;
    return [ipv4[1], ipv4[2], ipv4[3]].every((part) => Number(part) <= 255);
  } catch {
    return false;
  }
}
