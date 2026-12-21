import fs from 'node:fs';
import type { CallerProfile } from '@opsrelay/shared';

const DEFAULT_STORE_PATH = '/tmp/opsrelay-callers.json';

function normalizePhone(raw: string): string {
  return raw.trim().replace(/\s+/g, '');
}

export class CallerMemoryStore {
  private readonly profiles = new Map<string, CallerProfile>();
  private readonly filePath: string | null;

  constructor(filePath: string | null = DEFAULT_STORE_PATH) {
    this.filePath = filePath;
    this.loadBestEffort();
  }

  private loadBestEffort(): void {
    if (!this.filePath) return;
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const items = JSON.parse(raw) as CallerProfile[];
      if (Array.isArray(items)) {
        for (const item of items) {
          if (item && typeof item.phoneNumber === 'string') {
            this.profiles.set(item.phoneNumber, item);
          }
        }
      }
    } catch {
      // Ignore corrupt or unavailable tmp storage
    }
  }

  private saveBestEffort(): void {
    if (!this.filePath) return;
    try {
      fs.writeFileSync(
        this.filePath,
        JSON.stringify([...this.profiles.values()], null, 2),
        'utf8',
      );
    } catch {
      // Best-effort persistence only
    }
  }

  public getProfile(rawPhone: string): CallerProfile | null {
    const key = normalizePhone(rawPhone);
    const found = this.profiles.get(key);
    return found ? structuredClone(found) : null;
  }

  public recordCallStart(rawPhone: string): CallerProfile {
    const key = normalizePhone(rawPhone);
    const existing = this.profiles.get(key);
    const now = new Date().toISOString();

    const next: CallerProfile = existing
      ? {
          ...existing,
          callCount: existing.callCount + 1,
          lastCallAt: now,
        }
      : {
          phoneNumber: key,
          callCount: 1,
          lastCallAt: now,
          preferredLanguage: 'en-US',
          resolvedIncidents: [],
        };

    this.profiles.set(key, next);
    this.saveBestEffort();
    return structuredClone(next);
  }

  public setPreferredLanguage(rawPhone: string, languageCode: string): void {
    const key = normalizePhone(rawPhone);
    const existing = this.profiles.get(key);
    if (!existing) return;
    existing.preferredLanguage = languageCode;
    this.saveBestEffort();
  }

  public recordResolvedIncident(rawPhone: string, incidentId: string): void {
    const key = normalizePhone(rawPhone);
    const existing = this.profiles.get(key);
    if (!existing) return;
    if (!existing.resolvedIncidents.includes(incidentId)) {
      existing.resolvedIncidents = [
        incidentId,
        ...existing.resolvedIncidents,
      ].slice(0, 10);
    }
    this.saveBestEffort();
  }

  public updateLookupMetadata(
    rawPhone: string,
    meta: { callerCountry?: string; lineType?: string },
  ): void {
    const key = normalizePhone(rawPhone);
    const existing = this.profiles.get(key);
    if (!existing) return;
    if (meta.callerCountry) existing.callerCountry = meta.callerCountry;
    if (meta.lineType) existing.lineType = meta.lineType;
    this.saveBestEffort();
  }

  public listRecentProfiles(limit = 10): CallerProfile[] {
    return [...this.profiles.values()]
      .sort((a, b) => b.lastCallAt.localeCompare(a.lastCallAt))
      .slice(0, limit)
      .map((p) => structuredClone(p));
  }
}
