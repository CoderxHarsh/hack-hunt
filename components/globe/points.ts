import type { Hackathon } from "@/lib/types";

/** [lon, lat] for places that show up in event locations. Cities first, then states, then country centres. */
const CITIES: Record<string, [number, number]> = {
  mumbai: [72.88, 19.08], "navi mumbai": [73.02, 19.03], thane: [72.98, 19.22], delhi: [77.21, 28.61],
  "new delhi": [77.21, 28.61], bangalore: [77.59, 12.97], bengaluru: [77.59, 12.97], hyderabad: [78.49, 17.39],
  chennai: [80.27, 13.08], kolkata: [88.36, 22.57], pune: [73.86, 18.52], ahmedabad: [72.57, 23.02],
  jaipur: [75.79, 26.91], lucknow: [80.95, 26.85], chandigarh: [76.78, 30.73], mohali: [76.72, 30.7],
  noida: [77.39, 28.54], "greater noida": [77.5, 28.47], gurugram: [77.03, 28.46], gurgaon: [77.03, 28.46],
  coimbatore: [76.96, 11.02], kochi: [76.27, 9.93], ernakulam: [76.29, 9.98], thiruvananthapuram: [76.94, 8.52],
  bhopal: [77.41, 23.26], indore: [75.86, 22.72], nagpur: [79.09, 21.15], bhubaneswar: [85.82, 20.3],
  guwahati: [91.74, 26.14], patna: [85.14, 25.59], ranchi: [85.31, 23.34], dehradun: [78.03, 30.32],
  visakhapatnam: [83.22, 17.69], vijayawada: [80.65, 16.51], madurai: [78.12, 9.93], vellore: [79.13, 12.92],
  mysuru: [76.64, 12.3], mysore: [76.64, 12.3], mangaluru: [74.86, 12.91], mangalore: [74.86, 12.91],
  manipal: [74.79, 13.35], surat: [72.83, 21.17], vadodara: [73.18, 22.31], patiala: [76.39, 30.34],
  rajpura: [76.59, 30.48], amritsar: [74.87, 31.63], ludhiana: [75.86, 30.9], kharagpur: [87.31, 22.35],
  roorkee: [77.89, 29.85], varanasi: [82.97, 25.32], raipur: [81.63, 21.25], warangal: [79.59, 17.97],
  trichy: [78.7, 10.79], tiruchirappalli: [78.7, 10.79], kanpur: [80.33, 26.45], agra: [78.01, 27.18],
  jodhpur: [73.02, 26.24], udaipur: [73.71, 24.59], pilani: [75.59, 28.37], sonipat: [77.02, 28.99],
  "san francisco": [-122.42, 37.77], "santa clara": [-121.95, 37.35], "new york": [-74.0, 40.71],
  boston: [-71.06, 42.36], philadelphia: [-75.17, 39.95], seattle: [-122.33, 47.61], chicago: [-87.63, 41.88],
  "los angeles": [-118.24, 34.05], atlanta: [-84.39, 33.75], austin: [-97.74, 30.27], pittsburgh: [-79.99, 40.44],
  toronto: [-79.38, 43.65], waterloo: [-80.52, 43.46], vancouver: [-123.12, 49.28], burnaby: [-122.97, 49.25],
  montreal: [-73.57, 45.5], ottawa: [-75.7, 45.42], winnipeg: [-97.14, 49.9], mississauga: [-79.64, 43.59],
  oakville: [-79.69, 43.47], london: [-0.13, 51.51], brighton: [-0.14, 50.82], manchester: [-2.24, 53.48],
  edinburgh: [-3.19, 55.95], harare: [31.05, -17.83], singapore: [103.82, 1.35], bangkok: [100.5, 13.75],
  dubai: [55.27, 25.2], lagos: [3.38, 6.52], nairobi: [36.82, -1.29], berlin: [13.4, 52.52], paris: [2.35, 48.86],
  madrid: [-3.7, 40.42], barcelona: [2.17, 41.39], sydney: [151.2, -33.87], tokyo: [139.69, 35.69],
  dhaka: [90.41, 23.81], karachi: [67.0, 24.86], lahore: [74.36, 31.52], kathmandu: [85.32, 27.72],
};

const REGIONS: Record<string, [number, number]> = {
  karnataka: [76.0, 14.5], "tamil nadu": [78.6, 11.1], maharashtra: [75.7, 19.6], kerala: [76.3, 10.5],
  keralam: [76.3, 10.5], telangana: [79.0, 18.1], "uttar pradesh": [80.9, 26.8], punjab: [75.3, 30.9],
  gujarat: [71.2, 22.3], "west bengal": [87.9, 22.98], rajasthan: [74.2, 27.0], haryana: [76.1, 29.1],
  "madhya pradesh": [78.7, 23.5], odisha: [85.1, 20.9], "andhra pradesh": [79.7, 15.9], uttarakhand: [79.0, 30.1],
  bihar: [85.3, 25.1], assam: [92.9, 26.2], goa: [74.12, 15.3], jharkhand: [85.3, 23.6],
  ontario: [-79.4, 44.0], "british columbia": [-123.0, 49.5], california: [-120.0, 37.0], texas: [-98.5, 31.0],
};

const COUNTRIES: Record<string, [number, number]> = {
  India: [78.9, 21.0], "United States": [-95.7, 38.5], Canada: [-79.4, 45.0], "United Kingdom": [-1.5, 52.5],
  Germany: [10.4, 51.2], France: [2.2, 46.2], Spain: [-3.7, 40.4], Thailand: [100.99, 15.87], Singapore: [103.82, 1.35],
  Zimbabwe: [29.15, -19.0], Nigeria: [8.68, 9.08], Kenya: [37.9, 0.0], Pakistan: [69.3, 30.4], Bangladesh: [90.36, 23.68],
  "United Arab Emirates": [54.4, 23.4], Australia: [134.0, -25.0], Netherlands: [5.29, 52.13], Mexico: [-102.5, 23.6],
  Brazil: [-51.9, -14.2], Ireland: [-8.24, 53.41], Japan: [138.25, 36.2], Indonesia: [113.9, -0.79],
  Malaysia: [101.98, 4.21], Philippines: [121.77, 12.88], Nepal: [84.12, 28.39], "Sri Lanka": [80.77, 7.87],
  Egypt: [30.8, 26.8], "South Africa": [22.9, -30.6], Ghana: [-1.02, 7.95], Italy: [12.57, 41.87],
  Switzerland: [8.23, 46.82], Sweden: [18.6, 60.1], Poland: [19.15, 51.92], Portugal: [-8.22, 39.4],
  Turkey: [35.24, 38.96], "South Korea": [127.77, 35.91], Vietnam: [108.28, 14.06], Rwanda: [29.87, -1.94],
};

const word = (k: string) => new RegExp(`(^|[^a-z])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z])`);
const CITY_RE = Object.entries(CITIES).sort((a, b) => b[0].length - a[0].length).map(([k, v]) => [word(k), v] as const);
const REGION_RE = Object.entries(REGIONS).sort((a, b) => b[0].length - a[0].length).map(([k, v]) => [word(k), v] as const);

/** Small stable offset so several events in one city don't sit on one dot. */
function jitter(id: string, spread: number): [number, number] {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const a = ((h >>> 0) % 1000) / 1000, b = (((h >>> 10) >>> 0) % 1000) / 1000;
  return [(a - 0.5) * spread, (b - 0.5) * spread];
}

export interface GlobePoint {
  lon: number;
  lat: number;
  /** 0 = closes within 3 days (shown hot), 1 = later. */
  urgent: boolean;
}

/** In-person and hybrid events placed on the map; returns how many online events there are for the orbit ring. */
export function globePoints(list: Hackathon[], now = Date.now()): { points: GlobePoint[]; online: number } {
  const points: GlobePoint[] = [];
  let online = 0;
  for (const h of list) {
    if (h.mode === "online") {
      online++;
      continue;
    }
    const text = (h.location ?? "").toLowerCase();
    let at = CITY_RE.find(([re]) => re.test(text))?.[1];
    let spread = 0.6;
    if (!at) {
      at = REGION_RE.find(([re]) => re.test(text))?.[1];
      spread = 2.5;
    }
    if (!at && h.country) {
      at = COUNTRIES[h.country];
      spread = 6;
    }
    if (!at) continue;
    const [dx, dy] = jitter(h.id, spread);
    const ms = h.deadline ? +new Date(h.deadline) - now : Infinity;
    points.push({ lon: at[0] + dx, lat: at[1] + dy, urgent: ms < 3 * 86400000 });
  }
  return { points, online };
}
