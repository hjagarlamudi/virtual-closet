import type { WeatherOption } from '../types/closet';

export interface LocalWeatherData {
  city: string;
  state: string;
  resolvedName: string;
  temperatureF: number;
  highF: number;
  lowF: number;
  precipitationIn: number;
  rainIn: number;
  peakPrecipProbability: number;
  peakPrecipTimeLabel: string | null;
  precipitationLikely: boolean;
  forecastLaterWet: boolean;
  laterWetCondition: string | null;
  weatherCode: number;
  condition: string;
  isRaining: boolean;
  bucket: WeatherOption;
  restOfDaySummary: string;
  fetchedAt: number;
  isDemo?: boolean;
}

const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;
const weatherCache = new Map<string, LocalWeatherData>();

const US_STATE_NAMES: Record<string, string> = {
  AL: 'alabama',
  AK: 'alaska',
  AZ: 'arizona',
  AR: 'arkansas',
  CA: 'california',
  CO: 'colorado',
  CT: 'connecticut',
  DE: 'delaware',
  DC: 'district of columbia',
  FL: 'florida',
  GA: 'georgia',
  HI: 'hawaii',
  ID: 'idaho',
  IL: 'illinois',
  IN: 'indiana',
  IA: 'iowa',
  KS: 'kansas',
  KY: 'kentucky',
  LA: 'louisiana',
  ME: 'maine',
  MD: 'maryland',
  MA: 'massachusetts',
  MI: 'michigan',
  MN: 'minnesota',
  MS: 'mississippi',
  MO: 'missouri',
  MT: 'montana',
  NE: 'nebraska',
  NV: 'nevada',
  NH: 'new hampshire',
  NJ: 'new jersey',
  NM: 'new mexico',
  NY: 'new york',
  NC: 'north carolina',
  ND: 'north dakota',
  OH: 'ohio',
  OK: 'oklahoma',
  OR: 'oregon',
  PA: 'pennsylvania',
  RI: 'rhode island',
  SC: 'south carolina',
  SD: 'south dakota',
  TN: 'tennessee',
  TX: 'texas',
  UT: 'utah',
  VT: 'vermont',
  VA: 'virginia',
  WA: 'washington',
  WV: 'west virginia',
  WI: 'wisconsin',
  WY: 'wyoming',
};

interface GeocodingResult {
  name?: string;
  admin1?: string;
  country_code?: string;
  latitude?: number;
  longitude?: number;
}

export function normalizeLocationKey(city: string, state: string): string {
  return `${city.trim().toLowerCase()}|${state.trim().toLowerCase()}`;
}

export function describeWeatherCode(code: number): { condition: string; isWet: boolean } {
  switch (code) {
    case 0:
      return { condition: 'Clear', isWet: false };
    case 1:
      return { condition: 'Mostly clear', isWet: false };
    case 2:
      return { condition: 'Partly cloudy', isWet: false };
    case 3:
      return { condition: 'Overcast', isWet: false };
    case 45:
    case 48:
      return { condition: 'Foggy', isWet: false };
    case 51:
    case 53:
    case 55:
      return { condition: 'Drizzle', isWet: true };
    case 56:
    case 57:
      return { condition: 'Freezing drizzle', isWet: true };
    case 61:
      return { condition: 'Light rain', isWet: true };
    case 63:
      return { condition: 'Rain', isWet: true };
    case 65:
      return { condition: 'Heavy rain', isWet: true };
    case 66:
    case 67:
      return { condition: 'Freezing rain', isWet: true };
    case 71:
    case 73:
    case 75:
    case 77:
      return { condition: 'Snow', isWet: true };
    case 80:
    case 81:
    case 82:
      return { condition: 'Rain showers', isWet: true };
    case 85:
    case 86:
      return { condition: 'Snow showers', isWet: true };
    case 95:
      return { condition: 'Thunderstorm', isWet: true };
    case 96:
    case 99:
      return { condition: 'Thunderstorm & hail', isWet: true };
    default:
      return { condition: 'Variable', isWet: false };
  }
}

export function formatForecastHourLabel(isoLocalTime: string): string | null {
  const match = /T(\d{2}):\d{2}/.exec(isoLocalTime);
  if (!match) return null;
  const hour24 = Number(match[1]);
  if (!Number.isFinite(hour24)) return null;
  if (hour24 === 0) return '12 AM';
  if (hour24 < 12) return `${hour24} AM`;
  if (hour24 === 12) return '12 PM';
  return `${hour24 - 12} PM`;
}

export function deriveWeatherBucket(
  temperatureF: number,
  isWet: boolean,
  precipitationIn: number,
  highF = temperatureF,
  lowF = temperatureF,
  peakPrecipProbability = 0
): WeatherOption {
  if (isWet || precipitationIn >= 0.04 || peakPrecipProbability >= 50) return 'rainy';
  if (temperatureF >= 78 || highF >= 82) return 'hot';
  if (temperatureF <= 54 || lowF <= 46) return 'cold';
  return 'mild';
}

export interface HourlyForecastInput {
  time?: unknown;
  temperature_2m?: unknown;
  precipitation_probability?: unknown;
  precipitation?: unknown;
  weather_code?: unknown;
}

export interface RestOfDaySummaryResult {
  highF: number;
  lowF: number;
  peakPrecipProbability: number;
  peakPrecipTimeLabel: string | null;
  totalExpectedPrecipIn: number;
  precipitationLikely: boolean;
  forecastLaterWet: boolean;
  laterWetCondition: string | null;
  restOfDaySummary: string;
}

export function summarizeRestOfDayForecast(
  currentTempF: number,
  currentCondition: string,
  isCurrentWet: boolean,
  currentIsoTime: string | undefined,
  hourly: HourlyForecastInput | undefined
): RestOfDaySummaryResult {
  const times = Array.isArray(hourly?.time) ? hourly.time : [];
  const temps = Array.isArray(hourly?.temperature_2m) ? hourly.temperature_2m : [];
  const probs = Array.isArray(hourly?.precipitation_probability)
    ? hourly.precipitation_probability
    : [];
  const precips = Array.isArray(hourly?.precipitation) ? hourly.precipitation : [];
  const codes = Array.isArray(hourly?.weather_code) ? hourly.weather_code : [];

  const todayPrefix =
    typeof currentIsoTime === 'string' && currentIsoTime.length >= 10
      ? currentIsoTime.slice(0, 10)
      : '';
  const currentHourStart =
    typeof currentIsoTime === 'string' && currentIsoTime.length >= 13
      ? `${currentIsoTime.slice(0, 13)}:00`
      : '';

  const remainingIndices: number[] = [];
  for (let i = 0; i < times.length; i += 1) {
    const t = times[i];
    if (typeof t !== 'string') continue;
    if (todayPrefix && !t.startsWith(todayPrefix)) continue;
    if (currentHourStart && t < currentHourStart) continue;
    remainingIndices.push(i);
  }

  if (remainingIndices.length === 0 && times.length > 0) {
    remainingIndices.push(times.length - 1);
  }

  let highRaw = currentTempF;
  let lowRaw = currentTempF;
  let peakProb = 0;
  let peakProbIndex = -1;
  let peakProbPrecipAmt = -1;
  let totalPrecip = 0;
  let laterWetCondition: string | null = null;
  let laterWetTimeLabel: string | null = null;

  for (const idx of remainingIndices) {
    const tempVal = temps[idx];
    if (typeof tempVal === 'number' && Number.isFinite(tempVal)) {
      if (tempVal > highRaw) highRaw = tempVal;
      if (tempVal < lowRaw) lowRaw = tempVal;
    }

    const precipVal = precips[idx];
    const amt = typeof precipVal === 'number' && Number.isFinite(precipVal) ? Math.max(0, precipVal) : 0;
    totalPrecip += amt;

    const probVal = probs[idx];
    const prob =
      typeof probVal === 'number' && Number.isFinite(probVal)
        ? Math.min(100, Math.max(0, Math.round(probVal)))
        : 0;
    if (prob > peakProb || (prob === peakProb && prob > 0 && amt > peakProbPrecipAmt)) {
      peakProb = prob;
      peakProbIndex = idx;
      peakProbPrecipAmt = amt;
    }

    const codeVal = codes[idx];
    const tStr = typeof times[idx] === 'string' ? times[idx] : '';
    const isFutureHour = !currentHourStart || tStr > currentHourStart;
    if (typeof codeVal === 'number' && Number.isFinite(codeVal)) {
      const desc = describeWeatherCode(Math.round(codeVal));
      if (desc.isWet && (isFutureHour || !isCurrentWet) && !laterWetCondition) {
        laterWetCondition = desc.condition;
        laterWetTimeLabel = formatForecastHourLabel(tStr);
      }
    } else if (amt >= 0.02 && isFutureHour && !laterWetCondition) {
      laterWetCondition = 'Rain';
      laterWetTimeLabel = formatForecastHourLabel(tStr);
    }
  }

  const highF = Math.round(highRaw);
  const lowF = Math.round(lowRaw);
  const totalExpectedPrecipIn = Math.max(0, Number(totalPrecip.toFixed(2)));
  const peakPrecipTimeLabel =
    peakProb > 0 && peakProbIndex >= 0 && typeof times[peakProbIndex] === 'string'
      ? formatForecastHourLabel(times[peakProbIndex])
      : null;

  const forecastLaterWet =
    !isCurrentWet && (laterWetCondition !== null || peakProb >= 40 || totalExpectedPrecipIn >= 0.03);
  const precipitationLikely =
    isCurrentWet || laterWetCondition !== null || peakProb >= 35 || totalExpectedPrecipIn >= 0.02;

  const parts: string[] = [
    `${currentCondition} now (${Math.round(currentTempF)}°F)`,
    `rest of today ${highF}°/${lowF}°F`,
  ];
  if (forecastLaterWet) {
    const wetLabel = laterWetCondition ?? 'Rain';
    const when = laterWetTimeLabel ?? peakPrecipTimeLabel;
    parts.push(
      `${wetLabel} forecast later${when ? ` around ${when}` : ''}${
        peakProb > 0 ? ` (${peakProb}% chance)` : ''
      }`
    );
  } else if (peakProb > 0) {
    parts.push(
      `${peakProb}% peak precip chance${peakPrecipTimeLabel ? ` around ${peakPrecipTimeLabel}` : ''}`
    );
  } else {
    parts.push('dry through midnight');
  }
  if (totalExpectedPrecipIn > 0) {
    parts.push(`${totalExpectedPrecipIn}" expected`);
  }

  return {
    highF,
    lowF,
    peakPrecipProbability: peakProb,
    peakPrecipTimeLabel,
    totalExpectedPrecipIn,
    precipitationLikely,
    forecastLaterWet,
    laterWetCondition,
    restOfDaySummary: parts.join(' · '),
  };
}

function matchStateResult(results: GeocodingResult[], state: string): GeocodingResult | null {
  if (results.length === 0) return null;
  const target = state.trim().toLowerCase();
  if (!target) return results[0];

  const expandedTarget = US_STATE_NAMES[target.toUpperCase()] ?? target;

  const exact = results.find((r) => {
    const admin = (r.admin1 ?? '').trim().toLowerCase();
    return admin === expandedTarget || admin === target;
  });
  if (exact) return exact;

  const partial = results.find((r) => {
    const admin = (r.admin1 ?? '').trim().toLowerCase();
    return admin && (admin.includes(expandedTarget) || expandedTarget.includes(admin));
  });
  return partial ?? results[0];
}

async function fetchJsonWithTimeout(url: string, parentSignal?: AbortSignal): Promise<any> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  const forwardAbort = () => controller.abort();
  if (parentSignal) {
    if (parentSignal.aborted) {
      window.clearTimeout(timeoutId);
      throw new DOMException('Aborted', 'AbortError');
    }
    parentSignal.addEventListener('abort', forwardAbort, { once: true });
  }

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Weather service returned ${res.status}`);
    }
    return await res.json();
  } finally {
    window.clearTimeout(timeoutId);
    if (parentSignal) {
      parentSignal.removeEventListener('abort', forwardAbort);
    }
  }
}

export function getCachedLocalWeather(city: string, state: string): LocalWeatherData | null {
  const key = normalizeLocationKey(city, state);
  const hit = weatherCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.fetchedAt > WEATHER_CACHE_TTL_MS) {
    weatherCache.delete(key);
    return null;
  }
  return hit;
}

export function buildDemoLocalWeather(city: string, state: string): LocalWeatherData {
  const cleanCity = city.trim() || 'San Francisco';
  const cleanState = state.trim() || 'CA';
  return {
    city: cleanCity,
    state: cleanState,
    resolvedName: `${cleanCity}, ${cleanState}`,
    temperatureF: 61,
    highF: 68,
    lowF: 51,
    precipitationIn: 0,
    rainIn: 0,
    peakPrecipProbability: 20,
    peakPrecipTimeLabel: '6 PM',
    precipitationLikely: false,
    forecastLaterWet: false,
    laterWetCondition: null,
    weatherCode: 2,
    condition: 'Partly cloudy',
    isRaining: false,
    bucket: 'mild',
    restOfDaySummary:
      'Partly cloudy now (61°F) · rest of today 68°/51°F · 20% peak precip chance around 6 PM',
    fetchedAt: Date.now(),
    isDemo: true,
  };
}

/**
 * Resolves city/state via Open-Meteo geocoding and fetches current conditions
 * plus remaining-day hourly forecast through midnight.
 * Never requires an API key. Throws on network/geocoding errors so callers can fall back gracefully.
 */
export async function fetchLocalWeather(
  city: string,
  state: string,
  signal?: AbortSignal
): Promise<LocalWeatherData> {
  const cleanCity = city.trim();
  const cleanState = state.trim();
  if (!cleanCity || !cleanState) {
    throw new Error('City and state are required for local weather.');
  }

  const cached = getCachedLocalWeather(cleanCity, cleanState);
  if (cached) return cached;

  // First try Open-Meteo geocoding with "CITY, STATE" per spec.
  const combinedQuery = encodeURIComponent(`${cleanCity}, ${cleanState}`);
  const combinedUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${combinedQuery}&count=5&language=en&format=json`;
  let geoJson = await fetchJsonWithTimeout(combinedUrl, signal);
  let results: GeocodingResult[] = Array.isArray(geoJson?.results) ? geoJson.results : [];

  // Fallback to searching city name alone and matching admin1 (state) when "CITY, STATE" yields no hit.
  if (results.length === 0) {
    const cityOnlyQuery = encodeURIComponent(cleanCity);
    const cityOnlyUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${cityOnlyQuery}&count=10&language=en&format=json`;
    geoJson = await fetchJsonWithTimeout(cityOnlyUrl, signal);
    results = Array.isArray(geoJson?.results) ? geoJson.results : [];
  }

  const match = matchStateResult(results, cleanState);
  if (
    !match ||
    typeof match.latitude !== 'number' ||
    typeof match.longitude !== 'number'
  ) {
    throw new Error(`Could not find weather coordinates for ${cleanCity}, ${cleanState}.`);
  }

  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(String(match.latitude))}` +
    `&longitude=${encodeURIComponent(String(match.longitude))}` +
    `&current=temperature_2m,weather_code` +
    `&hourly=temperature_2m,precipitation_probability,precipitation,weather_code` +
    `&forecast_days=1&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=auto`;

  const forecastJson = await fetchJsonWithTimeout(forecastUrl, signal);
  const current = forecastJson?.current;
  if (!current || typeof current.temperature_2m !== 'number') {
    throw new Error('Weather forecast did not include current conditions.');
  }

  const temperatureF = Math.round(current.temperature_2m);
  const weatherCode =
    typeof current.weather_code === 'number' && Number.isFinite(current.weather_code)
      ? Math.round(current.weather_code)
      : 0;

  const { condition, isWet } = describeWeatherCode(weatherCode);
  const summary = summarizeRestOfDayForecast(
    current.temperature_2m,
    condition,
    isWet,
    typeof current.time === 'string' ? current.time : undefined,
    forecastJson?.hourly as HourlyForecastInput | undefined
  );

  const isRaining = isWet || summary.forecastLaterWet || summary.totalExpectedPrecipIn > 0.02;
  const bucket = deriveWeatherBucket(
    temperatureF,
    isWet || summary.forecastLaterWet,
    summary.totalExpectedPrecipIn,
    summary.highF,
    summary.lowF,
    summary.peakPrecipProbability
  );

  const resolvedCity = typeof match.name === 'string' && match.name.trim() ? match.name.trim() : cleanCity;
  const resolvedState = cleanState.toUpperCase().length <= 3 ? cleanState.toUpperCase() : cleanState;

  const data: LocalWeatherData = {
    city: cleanCity,
    state: cleanState,
    resolvedName: `${resolvedCity}, ${resolvedState}`,
    temperatureF,
    highF: summary.highF,
    lowF: summary.lowF,
    precipitationIn: summary.totalExpectedPrecipIn,
    rainIn: summary.totalExpectedPrecipIn,
    peakPrecipProbability: summary.peakPrecipProbability,
    peakPrecipTimeLabel: summary.peakPrecipTimeLabel,
    precipitationLikely: summary.precipitationLikely,
    forecastLaterWet: summary.forecastLaterWet,
    laterWetCondition: summary.laterWetCondition,
    weatherCode,
    condition,
    isRaining,
    bucket,
    restOfDaySummary: summary.restOfDaySummary,
    fetchedAt: Date.now(),
  };

  weatherCache.set(normalizeLocationKey(cleanCity, cleanState), data);
  return data;
}
