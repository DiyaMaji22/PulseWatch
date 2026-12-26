import type { ApiKeyScope, WorkspaceRole, WorkspaceSettings } from './domain.js';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      user?: {
        id: string;
        email: string;
        name: string;
      };
      workspace?: {
        id: string;
        name: string;
        slug: string;
        role: WorkspaceRole;
        settings?: WorkspaceSettings;
      };
      apiKey?: {
        id: string;
        scopes: ApiKeyScope[];
      };
    }
  }
}

export {};
