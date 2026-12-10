// The sky: page colours follow the sun at the reader's rough location (from the time zone: no prompt,
// no network). t = 0 is full day (the light theme), t = 1 full night (the dark theme); in between the
// colours come from the DUSK ramp while the sun goes down and the DAWN ramp while it comes up.
// Used twice: bundled into <head> (first frame) and by the app (src/lib/theme.ts).

export interface Stop {
  t: number;
  scheme: 'light' | 'dark';
  v: Record<string, string>;
}
export type ThemeChoice = 'auto' | 'light' | 'dark';
export type RampName = 'dusk' | 'dawn';

// ---- where the reader roughly is -------------------------------------------------------------

const ZONES =
  // China is one time zone: when the city can't be told, Shenzhen.
  'Asia/Shanghai 22.54 114.06|Asia/Chongqing 22.54 114.06|Asia/Chungking 22.54 114.06|Asia/Harbin 22.54 114.06|PRC 22.54 114.06|Asia/Hong_Kong 22.3 114.2|Asia/Macau 22.2 113.5|Asia/Taipei 25 121.5|Asia/Urumqi 43.8 87.6|' +
  'Asia/Tokyo 35.7 139.7|Asia/Seoul 37.6 127|Asia/Singapore 1.3 103.8|' +
  'Asia/Kuala_Lumpur 3.1 101.7|Asia/Bangkok 13.8 100.5|Asia/Ho_Chi_Minh 10.8 106.7|Asia/Saigon 10.8 106.7|' +
  'Asia/Jakarta -6.2 106.8|Asia/Manila 14.6 121|Asia/Kolkata 21 78|Asia/Calcutta 21 78|Asia/Dubai 25.2 55.3|' +
  'Asia/Karachi 24.9 67|Asia/Dhaka 23.8 90.4|Asia/Kathmandu 27.7 85.3|Asia/Yangon 16.8 96.2|Asia/Riyadh 24.7 46.7|' +
  'Asia/Tehran 35.7 51.4|Asia/Jerusalem 31.8 35.2|Asia/Tashkent 41.3 69.3|Asia/Almaty 43.2 76.9|' +
  'Asia/Ulaanbaatar 47.9 106.9|Asia/Phnom_Penh 11.6 104.9|Asia/Colombo 6.9 79.9|Asia/Kabul 34.5 69.2|' +
  'Europe/London 51.5 -0.1|Europe/Dublin 53.3 -6.3|Europe/Lisbon 38.7 -9.1|Europe/Madrid 40.4 -3.7|Europe/Paris 48.9 2.35|' +
  'Europe/Brussels 50.8 4.4|Europe/Amsterdam 52.4 4.9|Europe/Berlin 52.5 13.4|Europe/Zurich 47.4 8.5|Europe/Rome 41.9 12.5|' +
  'Europe/Vienna 48.2 16.4|Europe/Prague 50.1 14.4|Europe/Warsaw 52.2 21|Europe/Budapest 47.5 19|Europe/Stockholm 59.3 18.1|' +
  'Europe/Oslo 59.9 10.8|Europe/Copenhagen 55.7 12.6|Europe/Helsinki 60.2 24.9|Europe/Athens 38 23.7|' +
  'Europe/Bucharest 44.4 26.1|Europe/Kiev 50.5 30.5|Europe/Kyiv 50.5 30.5|Europe/Istanbul 41 29|Europe/Moscow 55.8 37.6|' +
  'America/New_York 40.7 -74|America/Toronto 43.7 -79.4|America/Chicago 41.9 -87.6|America/Denver 39.7 -105|' +
  'America/Phoenix 33.4 -112.1|America/Los_Angeles 34.1 -118.2|America/Vancouver 49.3 -123.1|America/Anchorage 61.2 -149.9|' +
  'America/Halifax 44.6 -63.6|America/Mexico_City 19.4 -99.1|America/Havana 23.1 -82.4|America/Panama 9 -79.5|' +
  'America/Bogota 4.7 -74.1|America/Caracas 10.5 -66.9|America/Lima -12 -77|America/Santiago -33.4 -70.7|' +
  'America/Sao_Paulo -23.5 -46.6|America/Argentina/Buenos_Aires -34.6 -58.4|America/Buenos_Aires -34.6 -58.4|' +
  'Australia/Sydney -33.9 151.2|Australia/Melbourne -37.8 145|Australia/Brisbane -27.5 153|Australia/Perth -32 115.9|' +
  'Australia/Adelaide -34.9 138.6|Pacific/Auckland -36.8 174.8|Pacific/Honolulu 21.3 -157.9|Pacific/Fiji -18.1 178.4|' +
  'Africa/Cairo 30 31.2|Africa/Lagos 6.5 3.4|Africa/Nairobi -1.3 36.8|Africa/Johannesburg -26.2 28|' +
  'Africa/Casablanca 33.6 -7.6|Africa/Algiers 36.8 3.1|Africa/Accra 5.6 -0.2|Africa/Addis_Ababa 9 38.7|Africa/Kinshasa -4.3 15.3';
const SOUTH =
  /^(Australia|Antarctica)\/|Argentina|Sao_Paulo|Santiago|Montevideo|Asuncion|La_Paz|Lima|Johannesburg|Maputo|Harare|Windhoek|Auckland|Fiji|Chatham|Noumea|Tongatapu/;

export function place(zone: string, now: Date): [number, number] {
  for (const row of ZONES.split('|')) {
    const r = row.split(' ');
    if (r[0] === zone) return [+r[1], +r[2]];
  }
  // unknown zone: longitude from the UTC offset, latitude 30° in the likely hemisphere
  return [SOUTH.test(zone || '') ? -30 : 30, (-now.getTimezoneOffset() / 60) * 15];
}

// ---- the sun (SunCalc's formulas) --------------------------------------------------------------

const DAY_MS = 864e5;
const rad = Math.PI / 180;
const OBLIQ = rad * 23.4397;

/** Altitude of the sun in degrees. */
export function sunAltitude(date: Date, lat: number, lng: number): number {
  const d = date.valueOf() / DAY_MS - 0.5 + 2440588 - 2451545;
  const M = rad * (357.5291 + 0.98560028 * d);
  const C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + rad * 102.9372 + Math.PI;
  const dec = Math.asin(Math.sin(OBLIQ) * Math.sin(L));
  const ra = Math.atan2(Math.sin(L) * Math.cos(OBLIQ), Math.cos(L));
  const lw = rad * -lng;
  const phi = rad * lat;
  const H = rad * (280.16 + 360.9856235 * d) - lw - ra;
  return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)) / rad;
}

/** Where the sky is now in Auto: t from the sun's altitude (+6° → day, −8° → night). */
export function skyNow(now = new Date(), zone?: string): { t: number; ramp: RampName } {
  try {
    const z = zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const [lat, lng] = place(z, now);
    const alt = sunAltitude(now, lat, lng);
    const later = sunAltitude(new Date(now.getTime() + 6e5), lat, lng);
    if (!isFinite(alt) || !isFinite(later)) throw 0;
    const t = Math.min(1, Math.max(0, (6 - alt) / 14));
    return { t, ramp: later > alt ? 'dawn' : 'dusk' };
  } catch {
    const h = now.getHours();
    return { t: h >= 21 || h < 7 ? 1 : 0, ramp: 'dusk' };
  }
}

export function readChoice(): ThemeChoice {
  try {
    const raw = localStorage.getItem('szq:theme');
    const v = raw && raw.charAt(0) === '"' ? JSON.parse(raw) : raw;
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

// ---- colours: mixed in OKLab, alpha mixed straight --------------------------------------------

type Lab = [number, number, number, number];

function parse(c: string): Lab {
  c = c.trim();
  let r = 0, g = 0, b = 0, a = 1;
  if (c === 'transparent') a = 0;
  else if (c[0] === '#') {
    let h = c.slice(1);
    if (h.length <= 4) h = h.replace(/./g, (x) => x + x);
    r = parseInt(h.slice(0, 2), 16);
    g = parseInt(h.slice(2, 4), 16);
    b = parseInt(h.slice(4, 6), 16);
    if (h.length === 8) a = parseInt(h.slice(6, 8), 16) / 255;
  } else {
    const n = c.match(/[\d.]+%?/g) || [];
    [r, g, b] = n.slice(0, 3).map(Number);
    if (n[3] != null) a = n[3].endsWith('%') ? parseFloat(n[3]) / 100 : Number(n[3]);
  }
  const lin = (x: number) => ((x /= 255) <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    a,
  ];
}

function format([L, A, B, a]: Lab): string {
  const l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3);
  const m = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3);
  const s = Math.pow(L - 0.0894841775 * A - 1.291485548 * B, 3);
  const gam = (x: number) => {
    const v = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, v)) * 255);
  };
  const r = gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const g = gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const b = gam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  return a >= 0.999 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${Math.round(a * 1000) / 1000})`;
}

interface Parsed {
  t: number;
  scheme: 'light' | 'dark';
  v: Lab[];
}

const cache = new Map<Stop[], Parsed[]>();
function parsed(tokens: string[], ramp: Stop[]): Parsed[] {
  let p = cache.get(ramp);
  if (!p) {
    p = ramp
      .slice()
      .sort((x, y) => x.t - y.t)
      .map((s) => ({ t: s.t, scheme: s.scheme, v: tokens.map((k) => parse(s.v[k] ?? 'transparent')) }));
    cache.set(ramp, p);
  }
  return p;
}

/** Paint the page for position t on a ramp. At t = 0 or 1 the stylesheet's own light/dark theme is used. */
export function applySky(tokens: string[], ramp: Stop[], t: number, flip = -1, ground = '--q-sky-top') {
  const root = document.documentElement;
  const st = root.style;
  t = Math.min(1, Math.max(0, t));
  // ink and cards change sides in one step: never show a t inside it
  if (flip >= 0 && t > flip && t < flip + 0.001) t = t - flip < 0.0005 ? flip : flip + 0.001;
  const stops = parsed(tokens, ramp);
  let scheme: 'light' | 'dark';
  let groundValue = '';
  if (t <= 0 || t >= 1) {
    for (const k of tokens) st.removeProperty(k);
    scheme = t <= 0 ? 'light' : 'dark';
  } else {
    let i = 0;
    while (i < stops.length - 2 && t > stops[i + 1].t) i++;
    const a = stops[i], b = stops[i + 1];
    const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    for (let k = 0; k < tokens.length; k++) {
      const x = a.v[k], y = b.v[k];
      const v = format([x[0] + (y[0] - x[0]) * f, x[1] + (y[1] - x[1]) * f, x[2] + (y[2] - x[2]) * f, x[3] + (y[3] - x[3]) * f]);
      st.setProperty(tokens[k], v);
      if (tokens[k] === ground) groundValue = v;
    }
    scheme = f < 0.5 ? a.scheme : b.scheme;
  }
  if (root.getAttribute('data-theme') !== scheme) root.setAttribute('data-theme', scheme);
  st.colorScheme = scheme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    if (!groundValue && document.body) groundValue = getComputedStyle(root).getPropertyValue(ground).trim();
    if (groundValue) meta.setAttribute('content', groundValue);
  }
}
