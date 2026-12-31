import { EstimateSource } from '../delivery-estimator';
import { LogisticsProvider, ServiceabilityRequest, ServiceabilityResult } from './logistics-provider.interface';

export interface SourcedServiceability extends ServiceabilityResult {
  source: EstimateSource;
  /** Code of the provider used (MANUAL, or the courier's code). */
  providerCode: string;
  /** Why the default provider was not used, when the fallback answered. */
  fallbackReason?: string;
}

/**
 * Asks the default provider; if it fails and fallback is allowed, asks the fallback provider
 * (MANUAL when none is set). Internal rules are labelled INTERNAL_RULES, a courier's answer
 * PROVIDER, and an answer after a failure FALLBACK. Pure apart from the providers it calls.
 */
export async function serviceabilityWithFallback(
  request: ServiceabilityRequest,
  opts: {
    primary: LogisticsProvider;
    fallback: LogisticsProvider | null;
    allowFallback: boolean;
  },
): Promise<SourcedServiceability> {
  const source = (p: LogisticsProvider): EstimateSource => (p.mode === 'MANUAL' ? 'INTERNAL_RULES' : 'PROVIDER');
  try {
    const r = await opts.primary.checkServiceability(request);
    return { ...r, source: source(opts.primary), providerCode: opts.primary.code };
  } catch (e) {
    if (!opts.allowFallback || !opts.fallback || opts.fallback === opts.primary) throw e;
    const r = await opts.fallback.checkServiceability(request);
    return { ...r, source: 'FALLBACK', providerCode: opts.fallback.code, fallbackReason: e instanceof Error ? e.message : String(e) };
  }
}
