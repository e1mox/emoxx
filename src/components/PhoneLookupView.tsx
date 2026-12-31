import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Globe,
  Info,
  MapPin,
  Phone,
  Radio,
  RotateCw,
  Search,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type { PhoneLookupResponse } from '../types.ts';

interface PhoneLookupViewProps {
  phantomOsintConfigured: boolean;
  onOpenAdmin: () => void;
}

interface MappedPhoneDetails {
  phoneNumber: string | null;
  country: string | null;
  countryCode: string | null;
  carrier: string | null;
  lineType: string | null;
  region: string | null;
  city: string | null;
  sources: string[];
  publicRecords: Array<Record<string, unknown> | string>;
  extraFields: Array<{ key: string; value: string }>;
}

const NOT_AVAILABLE = 'Not Available';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function formatScalar(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const clean = value.trim();
    return clean.length > 0 ? clean : null;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return null;
}

function humanizeKey(key: string): string {
  return key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Inspects the actual returned Phantom OSINT JSON without fabricating any data.
 * Collects candidate objects (root, data, result, results[0], phone, location, carrier)
 * and extracts only fields actually present in the API response.
 */
function extractPhoneDetails(raw: unknown, fallbackNumber: string): MappedPhoneDetails {
  const result: MappedPhoneDetails = {
    phoneNumber: null,
    country: null,
    countryCode: null,
    carrier: null,
    lineType: null,
    region: null,
    city: null,
    sources: [],
    publicRecords: [],
    extraFields: [],
  };

  if (!isPlainObject(raw)) {
    return result;
  }

  const scopes: Array<Record<string, unknown>> = [raw];
  const pushScope = (v: unknown) => {
    if (isPlainObject(v)) scopes.push(v);
    else if (Array.isArray(v) && v.length > 0 && isPlainObject(v[0])) scopes.push(v[0]);
  };

  pushScope(raw.data);
  pushScope(raw.result);
  pushScope(raw.results);
  pushScope(raw.profile);
  pushScope(raw.info);
  pushScope(raw.phone_info);

  for (const sc of [...scopes]) {
    pushScope(sc.phone);
    pushScope(sc.number_info);
    pushScope(sc.carrier_info);
    pushScope(sc.location);
    pushScope(sc.geo);
    pushScope(sc.metadata);
  }

  const usedKeys = new Set<string>();

  const pick = (aliases: string[]): string | null => {
    for (const sc of scopes) {
      for (const alias of aliases) {
        if (alias in sc) {
          const val = formatScalar(sc[alias]);
          if (val !== null) {
            usedKeys.add(alias.toLowerCase());
            return val;
          }
          // Handle nested object like { name: "India", code: "IN" }
          if (isPlainObject(sc[alias])) {
            const nested = sc[alias] as Record<string, unknown>;
            const nestedVal =
              formatScalar(nested.name) ||
              formatScalar(nested.label) ||
              formatScalar(nested.value) ||
              formatScalar(nested.display);
            if (nestedVal !== null) {
              usedKeys.add(alias.toLowerCase());
              return nestedVal;
            }
          }
        }
      }
    }
    return null;
  };

  result.phoneNumber =
    pick(['phone_number', 'phoneNumber', 'international_format', 'international', 'e164', 'formatted', 'number', 'phone', 'query']) ||
    fallbackNumber ||
    null;

  result.country = pick(['country_name', 'countryName', 'country']);
  result.countryCode = pick(['country_code', 'countryCode', 'calling_code', 'callingCode', 'dial_code', 'dialCode', 'iso_code', 'country_prefix', 'prefix']);
  result.carrier = pick(['carrier', 'operator', 'network', 'service_provider', 'provider', 'telco', 'isp']);
  result.lineType = pick(['line_type', 'lineType', 'number_type', 'numberType', 'type', 'phone_type']);
  result.region = pick(['region', 'state', 'province', 'circle', 'administrative_area', 'location_name', 'area']);
  result.city = pick(['city', 'town', 'locality', 'district']);

  // Collect source information from actual response fields
  const sourceSet = new Set<string>();
  const sourceAliases = ['source', 'sources', 'data_source', 'data_sources', 'provider_name', 'origin', 'engine'];
  for (const sc of scopes) {
    for (const alias of sourceAliases) {
      if (!(alias in sc)) continue;
      const v = sc[alias];
      if (typeof v === 'string' && v.trim()) {
        sourceSet.add(v.trim());
        usedKeys.add(alias.toLowerCase());
      } else if (Array.isArray(v)) {
        for (const item of v) {
          const s = formatScalar(item) || (isPlainObject(item) ? formatScalar(item.name || item.source || item.title) : null);
          if (s) sourceSet.add(s);
        }
        usedKeys.add(alias.toLowerCase());
      }
    }
  }
  result.sources = Array.from(sourceSet).slice(0, 12);

  // Collect public records arrays actually returned by the API
  const recordAliases = ['records', 'public_records', 'publicRecords', 'breaches', 'mentions', 'profiles', 'accounts', 'hits', 'entries', 'items', 'matches', 'results'];
  for (const sc of scopes) {
    for (const alias of recordAliases) {
      const val = sc[alias];
      if (Array.isArray(val) && val.length > 0) {
        usedKeys.add(alias.toLowerCase());
        for (const item of val.slice(0, 20)) {
          if (isPlainObject(item) || typeof item === 'string') {
            result.publicRecords.push(item);
          }
        }
        if (result.publicRecords.length > 0) break;
      }
    }
    if (result.publicRecords.length > 0) break;
  }

  // Expose any other non-empty scalar fields from the primary data object so nothing real is hidden
  const primary =
    (isPlainObject(raw.data) ? raw.data : null) ||
    (isPlainObject(raw.result) ? raw.result : null) ||
    raw;
  const ignoreExtra = new Set(['status', 'success', 'ok', 'code', 'message', 'error', 'data', 'result', 'results', 'search_mode', 'query']);

  for (const [k, v] of Object.entries(primary)) {
    const lk = k.toLowerCase();
    if (usedKeys.has(lk) || ignoreExtra.has(lk)) continue;
    const scalar = formatScalar(v);
    if (scalar !== null) {
      result.extraFields.push({ key: humanizeKey(k), value: scalar });
    }
    if (result.extraFields.length >= 12) break;
  }

  return result;
}

export const PhoneLookupView: React.FC<PhoneLookupViewProps> = ({
  phantomOsintConfigured,
  onOpenAdmin,
}) => {
  const [phoneInput, setPhoneInput] = useState('');
  const [lastSearchedNumber, setLastSearchedNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string; retryable?: boolean } | null>(null);
  const [response, setResponse] = useState<PhoneLookupResponse | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const validateClientNumber = (raw: string): { valid: true; normalized: string } | { valid: false; error: string } => {
    const trimmed = raw.trim();
    if (!trimmed) return { valid: false, error: 'Please enter a phone number (e.g. +919876543210).' };
    if (!/^\+?[\d\s().-]+$/.test(trimmed)) {
      return { valid: false, error: 'Only digits, +, spaces, hyphens, and parentheses are allowed.' };
    }
    const hasPlus = trimmed.startsWith('+');
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      return { valid: false, error: 'Phone number must contain between 7 and 15 digits.' };
    }
    return { valid: true, normalized: hasPlus ? `+${digits}` : digits };
  };

  const runLookup = async (rawNumber: string) => {
    const check = validateClientNumber(rawNumber);
    if (!check.valid) {
      setResponse(null);
      setError({ message: check.error, code: 'INVALID_NUMBER', retryable: false });
      return;
    }

    setLastSearchedNumber(check.normalized);
    setLoading(true);
    setError(null);
    setResponse(null);
    setShowRawJson(false);

    try {
      const resp = await fetch('/api/lookup/number', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number: check.normalized }),
      });

      const payload = (await resp.json().catch(() => ({}))) as Partial<PhoneLookupResponse> & {
        error?: string;
        code?: string;
      };

      if (!resp.ok) {
        const code = payload.code || `HTTP_${resp.status}`;
        const retryable = ['TIMEOUT', 'NETWORK_ERROR', 'UPSTREAM_ERROR', 'RATE_LIMITED'].includes(code) || resp.status >= 500;
        setError({
          message: payload.error || `Lookup failed (HTTP ${resp.status}).`,
          code,
          retryable,
        });
        return;
      }

      setResponse({
        status: 'ok',
        number: payload.number || check.normalized,
        query: payload.query || check.normalized,
        raw: payload.raw ?? {},
        isEmpty: Boolean(payload.isEmpty),
      });
    } catch {
      setError({
        message: 'Network error while reaching the EMOXX backend. Check your connection and retry.',
        code: 'NETWORK_ERROR',
        retryable: true,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runLookup(phoneInput);
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard may be restricted in iframe
    }
  };

  const mapped = useMemo(() => {
    if (!response) return null;
    return extractPhoneDetails(response.raw, response.number);
  }, [response]);

  const rawJsonString = useMemo(() => {
    if (!response) return '';
    try {
      return JSON.stringify(response.raw, null, 2);
    } catch {
      return String(response.raw ?? '');
    }
  }, [response]);

  const detailFields: Array<{ label: string; value: string | null; icon: React.ReactNode }> = mapped
    ? [
        { label: 'Phone Number', value: mapped.phoneNumber, icon: <Phone className="w-4 h-4 text-sky-300" /> },
        { label: 'Country', value: mapped.country, icon: <Globe className="w-4 h-4 text-violet-300" /> },
        { label: 'Country Code', value: mapped.countryCode, icon: <Info className="w-4 h-4 text-sky-300" /> },
        { label: 'Carrier / Operator', value: mapped.carrier, icon: <Radio className="w-4 h-4 text-violet-300" /> },
        { label: 'Line Type', value: mapped.lineType, icon: <Smartphone className="w-4 h-4 text-sky-300" /> },
        { label: 'Region', value: mapped.region, icon: <MapPin className="w-4 h-4 text-violet-300" /> },
        { label: 'City', value: mapped.city, icon: <MapPin className="w-4 h-4 text-sky-300" /> },
        {
          label: 'Source Information',
          value: mapped.sources.length > 0 ? mapped.sources.join(', ') : null,
          icon: <Database className="w-4 h-4 text-violet-300" />,
        },
      ]
    : [];

  return (
    <div className="space-y-6 animate-glass-in">
      {/* Lookup Form Card */}
      <section className="liquid-glass rounded-3xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Phone Number OSINT Lookup
            </h1>
            <p className="text-sm text-slate-300/90 mt-1">
              Check authorized public carrier, country, line type, and region metadata through the secure Phantom OSINT backend proxy.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-300/90 whitespace-nowrap shrink-0">
            <ShieldCheck className="w-4 h-4 text-sky-300" />
            <span>History is not saved</span>
          </span>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Phone className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="tel"
              inputMode="tel"
              autoComplete="off"
              spellCheck={false}
              value={phoneInput}
              onChange={(e) => {
                setPhoneInput(e.target.value);
                if (error?.code === 'INVALID_NUMBER') setError(null);
              }}
              placeholder="Enter phone number with country code (e.g. +919876543210)"
              className="liquid-input w-full rounded-2xl pl-11 pr-4 py-3 text-sm font-mono-num outline-none min-h-[48px]"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !phoneInput.trim()}
            className="btn-primary-glass px-6 py-3 rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 min-h-[48px]"
          >
            <Search className="w-4 h-4" />
            <span>{loading ? 'Looking up...' : 'Lookup Number'}</span>
          </button>
        </form>

        {!phantomOsintConfigured && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-white/10 text-xs text-amber-200/90">
            <span>
              PHANTOM_OSINT_API_KEY is not configured yet on the backend. Add it securely in the Admin Console or server environment secrets to enable live lookups.
            </span>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="text-sky-300 hover:text-sky-200 underline underline-offset-4 whitespace-nowrap text-left"
            >
              Open Admin
            </button>
          </div>
        )}
      </section>

      {/* Animated Loading State */}
      {loading && (
        <section className="liquid-glass rounded-3xl p-6 space-y-5">
          <div className="flex items-center gap-3 text-sm text-sky-200">
            <RotateCw className="w-4 h-4 animate-spin text-sky-300" />
            <span>Querying Phantom OSINT securely for {lastSearchedNumber}...</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="rounded-2xl p-4 bg-slate-950/40 border border-white/10 space-y-2">
                <div className="h-3 w-20 rounded glass-skeleton" />
                <div className="h-5 w-32 rounded glass-skeleton" />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Error State with Retry */}
      {error && !loading && (
        <section className="liquid-glass rounded-2xl p-5 border-amber-400/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-amber-100">
                {error.code === 'AUTH_ERROR'
                  ? 'Authentication Error'
                  : error.code === 'RATE_LIMITED'
                    ? 'Rate Limit Reached'
                    : error.code === 'TIMEOUT'
                      ? 'Request Timed Out'
                      : error.code === 'INVALID_NUMBER'
                        ? 'Invalid Phone Number'
                        : error.code === 'NOT_CONFIGURED'
                          ? 'API Key Not Configured'
                          : 'Lookup Failed'}
              </p>
              <p className="text-xs text-amber-100/85 leading-relaxed">{error.message}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {error.code === 'NOT_CONFIGURED' && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="btn-secondary-glass px-4 py-2 rounded-xl text-xs font-medium whitespace-nowrap min-h-[38px]"
              >
                Open Admin
              </button>
            )}
            {error.retryable && lastSearchedNumber && (
              <button
                type="button"
                onClick={() => void runLookup(lastSearchedNumber)}
                className="btn-primary-glass px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap min-h-[38px]"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Empty Result State */}
      {response && response.isEmpty && !loading && (
        <section className="liquid-glass rounded-3xl p-10 text-center space-y-2.5 animate-glass-in">
          <Phone className="w-8 h-8 text-sky-300/60 mx-auto" />
          <h2 className="font-display text-lg font-semibold text-white">No Results Found</h2>
          <p className="text-sm text-slate-300/85">
            Phantom OSINT returned no public records for <span className="font-mono-num text-white">{response.number}</span>.
          </p>
        </section>
      )}

      {/* Result Details Card */}
      {response && !response.isEmpty && mapped && !loading && (
        <div className="space-y-6 animate-glass-in">
          <section className="liquid-glass rounded-3xl p-6 sm:p-7 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/10">
              <div className="min-w-0">
                <p className="text-xs text-slate-400">Verified Public Lookup Result</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white font-mono-num mt-0.5 truncate">
                  {mapped.phoneNumber || response.number}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopy(mapped.phoneNumber || response.number, 'num')}
                  className="btn-secondary-glass px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap min-h-[38px]"
                >
                  {copiedKey === 'num' ? <Check className="w-3.5 h-3.5 text-sky-300" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'num' ? 'Copied' : 'Copy Number'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void runLookup(response.number)}
                  className="btn-secondary-glass px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap min-h-[38px]"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {/* Core Metadata Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {detailFields.map((field) => (
                <div
                  key={field.label}
                  className="rounded-2xl p-4 bg-slate-950/45 border border-white/10 space-y-1.5 min-w-0"
                >
                  <div className="flex items-center gap-1.5 text-xs text-slate-400">
                    {field.icon}
                    <span className="truncate">{field.label}</span>
                  </div>
                  <p
                    className={`text-sm font-semibold break-words ${
                      field.value ? 'text-white' : 'text-slate-500 font-normal'
                    }`}
                  >
                    {field.value || NOT_AVAILABLE}
                  </p>
                </div>
              ))}
            </div>

            {/* Additional Actual Fields Returned by API */}
            {mapped.extraFields.length > 0 && (
              <div className="pt-4 border-t border-white/10 space-y-3">
                <h3 className="font-display text-base font-semibold text-white">Additional Returned Fields</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {mapped.extraFields.map((item) => (
                    <div
                      key={item.key}
                      className="rounded-xl px-4 py-3 bg-slate-950/35 border border-white/10 min-w-0"
                    >
                      <p className="text-[11px] text-slate-400 truncate">{item.key}</p>
                      <p className="text-sm text-slate-100 mt-0.5 break-words">{item.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Available Public Records */}
            <div className="pt-4 border-t border-white/10 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-base font-semibold text-white">Available Public Records</h3>
                <span className="font-mono-num text-xs text-slate-400">
                  {mapped.publicRecords.length} {mapped.publicRecords.length === 1 ? 'entry' : 'entries'}
                </span>
              </div>

              {mapped.publicRecords.length === 0 ? (
                <p className="text-sm text-slate-400">{NOT_AVAILABLE}</p>
              ) : (
                <div className="space-y-3">
                  {mapped.publicRecords.map((rec, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl p-4 bg-slate-950/45 border border-white/10 space-y-2"
                    >
                      {typeof rec === 'string' ? (
                        <p className="text-sm text-slate-200 break-words">{rec}</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {Object.entries(rec)
                            .map(([k, v]) => ({ k, v: formatScalar(v) }))
                            .filter((entry) => entry.v !== null)
                            .slice(0, 12)
                            .map((entry) => (
                              <div key={entry.k} className="min-w-0">
                                <p className="text-[11px] text-slate-400 truncate">{humanizeKey(entry.k)}</p>
                                <p className="text-xs text-slate-100 break-words">{entry.v}</p>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Collapsible Preserved Raw JSON Inspector */}
            <div className="pt-4 border-t border-white/10 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setShowRawJson((s) => !s)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-300 hover:text-sky-200"
                >
                  {showRawJson ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  <span>{showRawJson ? 'Hide Original API JSON' : 'Inspect Original API JSON'}</span>
                </button>
                {showRawJson && (
                  <button
                    type="button"
                    onClick={() => void handleCopy(rawJsonString, 'json')}
                    className="btn-secondary-glass px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"
                  >
                    {copiedKey === 'json' ? <Check className="w-3.5 h-3.5 text-sky-300" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'json' ? 'Copied' : 'Copy JSON'}</span>
                  </button>
                )}
              </div>

              {showRawJson && (
                <pre className="rounded-2xl p-4 bg-black/60 border border-white/10 text-xs font-mono text-sky-100 overflow-x-auto max-h-80 leading-relaxed">
                  {rawJsonString}
                </pre>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
