import { z } from 'zod';

const slug = z
  .string()
  .trim()
  .min(3)
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must use lowercase letters, numbers and hyphens');
export const createStatusPageSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .refine(
        (value) => !/[\u0000-\u001f\u007f]/.test(value),
        'Title cannot contain control characters'
      ),
    slug: slug.optional(),
    description: z.string().trim().max(500).default(''),
    monitorIds: z
      .array(z.string().regex(/^[a-f\d]{24}$/i))
      .max(100)
      .refine(
        (ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length,
        'A monitor can only be added once'
      )
      .default([]),
    isPublic: z.boolean().default(true)
  })
  .strict();
export const updateStatusPageSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .refine(
        (value) => !/[\u0000-\u001f\u007f]/.test(value),
        'Title cannot contain control characters'
      )
      .optional(),
    slug: slug.optional(),
    description: z.string().trim().max(500).optional(),
    monitorIds: z
      .array(z.string().regex(/^[a-f\d]{24}$/i))
      .max(100)
      .refine(
        (ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length,
        'A monitor can only be added once'
      )
      .optional(),
    isPublic: z.boolean().optional()
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'At least one field must be supplied');
