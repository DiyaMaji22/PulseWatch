// Helpers shared by the status-pages handlers.
import crypto from 'node:crypto';
import Monitor from '../../models/Monitor.js';

export function generatedSlug(title: string): string {
  const base =
    title
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 36) || 'status';
  return `${base}-${crypto.randomBytes(8).toString('hex')}`;
}

export async function ensureOwnedMonitors(
  ids: unknown[] | undefined,
  workspaceId: string
): Promise<boolean> {
  if (!ids?.length) return true;
  const normalizedIds = ids.map((id) => String(id));
  if (new Set(normalizedIds.map((id) => id.toLowerCase())).size !== normalizedIds.length) {
    return false;
  }
  return (
    (await Monitor.countDocuments({ _id: { $in: normalizedIds }, workspaceId })) ===
    normalizedIds.length
  );
}
