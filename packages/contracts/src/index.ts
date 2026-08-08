/**
 * Hand-maintained contract stubs until OpenAPI generation is wired (Phase 2).
 * Domain logic remains in Python (ADR-005).
 */

export type VerificationStatus = 'CONFIRMED' | 'CACHED' | 'ESTIMATED' | 'STALE' | 'NOT_FOUND';

export type MatchVerdict = 'MATCHED' | 'POSSIBLE_MATCH' | 'NO_MATCH';

export interface HealthResponse {
  status: 'ok';
  service: string;
  env: string;
  paper_only_mode: 'local_first';
  bind_host: string;
  auth_required: boolean;
  providers: Record<string, boolean>;
}

export interface ProviderCapabilities {
  provider_id: string;
  display_name: string;
  supported_search_fields: string[];
  freshness_ttl_seconds: number;
  verification_quality: 'confirmed' | 'estimated' | 'cached' | 'manual';
  deep_link_support: boolean;
  rate_limit_per_minute: number | null;
  requires_user_consent: boolean;
  live_enabled: boolean;
}
