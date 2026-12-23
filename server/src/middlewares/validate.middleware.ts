import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';

type RequestProperty = 'body' | 'query' | 'params';

export function validate(schema: ZodTypeAny, property: RequestProperty = 'body') {
  return (req: Request, res: Response, next: NextFunction): Response | void => {
    const result = schema.safeParse(req[property]);
    if (!result.success) {
      const errors = result.error.issues.map((issue) => ({
        field: issue.path.length ? issue.path.join('.') : property,
        message: issue.message
      }));
      return res.status(400).json({ success: false, message: 'Validation failed', errors });
    }
    req[property] = result.data;
    return next();
  };
}
