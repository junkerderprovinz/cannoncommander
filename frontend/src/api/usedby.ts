// The containers and VMs that use a path, as backend/internal/usedby/openapi.yaml describes them.
import { call, json } from './client';

export interface PathUser { kind: 'container' | 'vm'; name: string; state?: string; at: string; holds?: boolean }

export const usedby = {
  of: async (paths: string[]) => (await call<{ users: Record<string, PathUser[]> }>('/usedby', json('POST', { paths }))).body!.users,
};
