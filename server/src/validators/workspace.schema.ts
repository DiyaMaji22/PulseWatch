import { z } from 'zod';
export const updateWorkspaceSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    sloTargetPercentage: z.number().min(90).max(100).optional(),
    escalationMinutes: z.number().int().min(5).max(1440).optional()
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'At least one field must be supplied');
export const inviteSchema = z
  .object({
    email: z.string().email().max(254),
    role: z.enum(['admin', 'member', 'viewer']).default('member')
  })
  .strict();
export const acceptInvitationSchema = z.object({ token: z.string().min(20).max(200) }).strict();
export const memberRoleSchema = z.object({ role: z.enum(['admin', 'member', 'viewer']) }).strict();
export const webhookSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    url: z
      .string()
      .url()
      .max(2048)
      .refine((value) => {
        try {
          const url = new URL(value);
          return (
            url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash
          );
        } catch {
          return false;
        }
      }, 'Use an HTTPS URL without credentials, query parameters or fragments'),
    events: z
      .array(
        z.enum([
          'incident.opened',
          'incident.acknowledged',
          'incident.escalated',
          'incident.resolved',
          'ssl.expiring',
          'heartbeat.missed',
          'heartbeat.recovered'
        ])
      )
      .min(1)
      .max(7)
      .default(['incident.opened', 'incident.resolved'])
  })
  .strict();
