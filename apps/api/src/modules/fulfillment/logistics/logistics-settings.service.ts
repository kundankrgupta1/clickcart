import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { LogisticsProviderAccount, LogisticsSettings, ShippingZoneKey, ZoneRateRule } from '../../../database/entities';
import { credentialsKey, decryptCredentials, encryptCredentials, maskCredential } from './credentials-crypto';
import { LogisticsProvider } from './logistics-provider.interface';
import { DEFAULT_MANUAL_COURIERS, DEFAULT_RATE_CARD, ManualLogisticsProvider, MANUAL_PROVIDER } from './manual.provider';

const ZONES: ShippingZoneKey[] = ['LOCAL', 'REGIONAL', 'ZONAL', 'NATIONAL', 'SPECIAL'];
const CACHE_MS = 15_000;

export interface LogisticsSettingsInput {
  defaultProvider?: string;
  fallbackProvider?: string | null;
  allowFallback?: boolean;
  deliveryBufferDays?: number;
  pickupDays?: number[];
  courierDeliveryDays?: number[];
  rateCard?: Partial<Record<ShippingZoneKey, ZoneRateRule>>;
  unserviceablePincodes?: string[];
  manualCouriers?: string[];
}

/** Problems with a settings change; empty when it can be saved. Pure. */
export function settingsProblems(input: LogisticsSettingsInput, knownProviders: string[]): string[] {
  const out: string[] = [];
  const days = (label: string, d?: number[]) => {
    if (d === undefined) return;
    if (!d.length) out.push(`${label}: choose at least one day`);
    if (d.some((x) => !Number.isInteger(x) || x < 1 || x > 7)) out.push(`${label}: days are 1 (Monday) to 7 (Sunday)`);
    if (new Set(d).size !== d.length) out.push(`${label}: a day is listed twice`);
  };
  days('Pickup days', input.pickupDays);
  days('Courier delivery days', input.courierDeliveryDays);
  if (input.deliveryBufferDays !== undefined && (!Number.isInteger(input.deliveryBufferDays) || input.deliveryBufferDays < 0 || input.deliveryBufferDays > 30)) {
    out.push('Delivery buffer is 0 to 30 days');
  }
  for (const p of [input.defaultProvider, input.fallbackProvider]) {
    if (p && !knownProviders.includes(p)) out.push(`Unknown logistics provider ${p}`);
  }
  if (input.defaultProvider && input.fallbackProvider && input.defaultProvider === input.fallbackProvider) out.push('The fallback provider must differ from the default');
  if (input.rateCard) {
    for (const z of ZONES) {
      const r = input.rateCard[z];
      if (!r) {
        out.push(`Rate card: ${z} is missing`);
        continue;
      }
      const ints = [r.transitDaysMin, r.transitDaysMax, r.firstSlabCents, r.additionalSlabCents];
      if (ints.some((n) => !Number.isInteger(n) || n < 0)) out.push(`Rate card ${z}: days and prices must be whole numbers, 0 or more`);
      else if (r.transitDaysMin < 1 || r.transitDaysMax < r.transitDaysMin || r.transitDaysMax > 30) out.push(`Rate card ${z}: transit is 1 to 30 days, maximum not below minimum`);
      if (typeof r.serviceable !== 'boolean' || typeof r.codAvailable !== 'boolean') out.push(`Rate card ${z}: say whether it is served and whether COD is offered`);
    }
    const extra = Object.keys(input.rateCard).filter((k) => !ZONES.includes(k as ShippingZoneKey));
    if (extra.length) out.push(`Rate card: unknown zones ${extra.join(', ')}`);
  }
  if (input.unserviceablePincodes?.some((p) => !/^[1-9]\d{0,5}$/.test(p))) out.push('Unserviceable PIN codes are 1 to 6 digits (a prefix or a full PIN code)');
  if (input.manualCouriers?.some((c) => !c.trim() || c.trim().length > 60)) out.push('Courier names are 1 to 60 characters');
  return out;
}

/**
 * FR-LOG-001: logistics settings, provider accounts and the provider registry.
 * Only MANUAL is registered: no courier API has been implemented or tested yet.
 */
@Injectable()
export class LogisticsSettingsService {
  private cached: { at: number; value: LogisticsSettings } | null = null;
  readonly providers: ReadonlyMap<string, LogisticsProvider>;

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {
    const manual = new ManualLogisticsProvider(() => this.get());
    this.providers = new Map<string, LogisticsProvider>([[manual.code, manual]]);
  }

  async get(): Promise<LogisticsSettings> {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.value;
    const repo = this.dataSource.getRepository(LogisticsSettings);
    let row = await repo.findOne({ where: { id: 1 } });
    if (!row) {
      // The migration creates the row; this only covers a database built some other way.
      row = await repo.save(
        repo.create({ id: 1, rateCard: DEFAULT_RATE_CARD, manualCouriers: DEFAULT_MANUAL_COURIERS, pickupDays: [1, 2, 3, 4, 5, 6], courierDeliveryDays: [1, 2, 3, 4, 5, 6] }),
      );
    }
    this.cached = { at: Date.now(), value: row };
    return row;
  }

  provider(code: string | null | undefined): LogisticsProvider | null {
    return (code && this.providers.get(code)) || null;
  }

  async update(input: LogisticsSettingsInput, adminId: string | null) {
    const problems = settingsProblems(input, [...this.providers.keys()]);
    if (problems.length) throw new BadRequestException(problems);
    const current = await this.get();
    const next: Partial<LogisticsSettings> = {
      ...(input.defaultProvider !== undefined ? { defaultProvider: input.defaultProvider } : {}),
      ...(input.fallbackProvider !== undefined ? { fallbackProvider: input.fallbackProvider || null } : {}),
      ...(input.allowFallback !== undefined ? { allowFallback: input.allowFallback } : {}),
      ...(input.deliveryBufferDays !== undefined ? { deliveryBufferDays: input.deliveryBufferDays } : {}),
      ...(input.pickupDays ? { pickupDays: [...input.pickupDays].sort() } : {}),
      ...(input.courierDeliveryDays ? { courierDeliveryDays: [...input.courierDeliveryDays].sort() } : {}),
      ...(input.rateCard ? { rateCard: Object.fromEntries(ZONES.map((z) => [z, input.rateCard![z]])) as LogisticsSettings['rateCard'] } : {}),
      ...(input.unserviceablePincodes ? { unserviceablePincodes: [...new Set(input.unserviceablePincodes.map((p) => p.trim()))] } : {}),
      ...(input.manualCouriers ? { manualCouriers: [...new Set(input.manualCouriers.map((c) => c.trim()))] } : {}),
    };
    if (next.defaultProvider && next.defaultProvider !== MANUAL_PROVIDER) {
      const account = await this.dataSource.getRepository(LogisticsProviderAccount).findOne({ where: { providerCode: next.defaultProvider } });
      if (!account?.isEnabled) throw new BadRequestException(`Enable ${next.defaultProvider} before making it the default`);
    }
    await this.dataSource.getRepository(LogisticsSettings).update({ id: 1 }, { ...next, version: current.version + 1, updatedByAdminId: adminId });
    this.cached = null;
    return this.view();
  }

  /** Settings plus providers for the admin screen. Secrets are never included. */
  async view() {
    const settings = await this.get();
    const accounts = await this.dataSource.getRepository(LogisticsProviderAccount).find();
    return {
      settings,
      credentialsKeyConfigured: Boolean(credentialsKey(this.config.get<string>('LOGISTICS_CREDENTIALS_KEY'))),
      providers: [...this.providers.values()].map((p) => {
        const a = accounts.find((x) => x.providerCode === p.code);
        return {
          code: p.code,
          displayName: p.displayName,
          mode: p.mode,
          capabilities: [...p.capabilities],
          credentialFields: p.credentialFields,
          isEnabled: p.code === MANUAL_PROVIDER ? true : Boolean(a?.isEnabled),
          credentialsSaved: Boolean(a?.credentialsEncrypted),
          credentialsMasked: a?.credentialsMasked ?? {},
          pickupLocations: a?.pickupLocations ?? {},
          lastTestedAt: a?.lastTestedAt ?? null,
          lastTestOk: a?.lastTestOk ?? null,
          lastTestMessage: a?.lastTestMessage ?? null,
        };
      }),
    };
  }

  /** Save credentials (encrypted), pickup locations and the enabled flag of one provider. */
  async saveAccount(
    code: string,
    input: { isEnabled?: boolean; credentials?: Record<string, string>; pickupLocations?: Record<string, string> },
    adminId: string | null,
  ) {
    const p = this.provider(code);
    if (!p) throw new NotFoundException(`Unknown logistics provider ${code}`);
    if (p.code === MANUAL_PROVIDER) throw new BadRequestException('Manual mode is always available and has no account');
    const repo = this.dataSource.getRepository(LogisticsProviderAccount);
    const account = (await repo.findOne({ where: { providerCode: code } })) ?? repo.create({ providerCode: code, isEnabled: false });
    if (input.credentials) {
      const key = credentialsKey(this.config.get<string>('LOGISTICS_CREDENTIALS_KEY'));
      if (!key) throw new BadRequestException('Set LOGISTICS_CREDENTIALS_KEY (32 bytes, base64) on the server before saving courier credentials');
      const missing = p.credentialFields.filter((f) => f.required && !input.credentials![f.key]?.trim()).map((f) => f.label);
      if (missing.length) throw new BadRequestException(`Missing: ${missing.join(', ')}`);
      const values = Object.fromEntries(p.credentialFields.filter((f) => input.credentials![f.key] !== undefined).map((f) => [f.key, input.credentials![f.key].trim()]));
      account.credentialsEncrypted = encryptCredentials(values, key);
      account.credentialsMasked = Object.fromEntries(p.credentialFields.filter((f) => values[f.key]).map((f) => [f.key, maskCredential(values[f.key], f.secret)]));
      account.lastTestOk = null;
    }
    if (input.pickupLocations) account.pickupLocations = input.pickupLocations;
    if (input.isEnabled !== undefined) {
      if (input.isEnabled && !account.lastTestOk) throw new BadRequestException('Test the connection successfully before enabling the provider');
      account.isEnabled = input.isEnabled;
    }
    account.updatedByAdminId = adminId;
    await repo.save(account);
    this.cached = null;
    return this.view();
  }

  async testConnection(code: string) {
    const p = this.provider(code);
    if (!p) throw new NotFoundException(`Unknown logistics provider ${code}`);
    if (p.code === MANUAL_PROVIDER) return p.testConnection({});
    const repo = this.dataSource.getRepository(LogisticsProviderAccount);
    const account = await repo.findOne({ where: { providerCode: code } });
    const key = credentialsKey(this.config.get<string>('LOGISTICS_CREDENTIALS_KEY'));
    if (!account?.credentialsEncrypted || !key) throw new BadRequestException('Save the credentials first');
    let result;
    try {
      result = await p.testConnection(decryptCredentials(account.credentialsEncrypted, key));
    } catch (e) {
      result = { ok: false, message: e instanceof Error ? e.message : String(e) };
    }
    await repo.update(account.id, { lastTestedAt: new Date(), lastTestOk: result.ok, lastTestMessage: result.message.slice(0, 500) });
    return result;
  }
}
