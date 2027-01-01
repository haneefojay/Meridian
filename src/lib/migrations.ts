import type { AppState } from '../types';
import { legacySchema, validateWorkspace } from './validation';

export function migrateWorkspace(input: unknown): AppState {
  if (!input || typeof input !== 'object' || !('version' in input)) {
    throw new Error('Missing Meridian workspace version.');
  }
  if (input.version === 1) {
    const legacy = legacySchema.safeParse(input);
    if (!legacy.success) {
      const issue = legacy.error.issues[0];
      throw new Error(`Invalid v1 backup at ${issue.path.join('.') || 'root'}: ${issue.message}`);
    }
    return migrateWorkspace({ ...legacy.data, version: 2, initialized: true, archivedTasks: [] });
  }
  // Historical display times lack a reliable timestamp. Leave completedAtMs absent.
  if (input.version === 2) return validateWorkspace({ ...input, version: 3 });
  if (input.version !== 3) throw new Error('Unsupported workspace version. Check for an app update.');
  return validateWorkspace(input);
}

export function parseBackup(json: string): AppState {
  return migrateWorkspace(JSON.parse(json));
}
