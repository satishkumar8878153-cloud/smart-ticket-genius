import type { RouteSearchResponse, RouteTrain, StationMatch } from "./api";

export type TimetableRecord = {
  number: string;
  name: string;
  from_station_code: string;
  to_station_code: string;
  from_station_name?: string;
  to_station_name?: string;
  departure?: string;
  arrival?: string;
  duration_h?: number;
  duration_m?: number;
};

// Same established city groups as the existing backend. Every code must also
// exist in the fetched source; these are not invented stations or routes.
const CITY_GROUPS: Record<string, string[]> = {
  patna: ["PNBE", "RJPB", "DNR", "PPTA", "PNC"],
  delhi: ["NDLS", "DLI", "NZM", "ANVT"],
  mumbai: ["MMCT", "BCT", "CSMT", "LTT", "BDTS"],
  kolkata: ["HWH", "SDAH", "KOAA", "SHM"],
  chennai: ["MAS", "MS"],
  bengaluru: ["SBC", "BNC", "YPR"],
};

export function matchStations(query: string, stations: StationMatch[], limit = 6): StationMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const rank = (s: StationMatch) => {
    if (s.code.toLowerCase() === q) return 0;
    if (s.name?.toLowerCase() === q) return 1;
    if (s.city?.toLowerCase() === q) return 2;
    return 3;
  };
  return stations.filter((s) => [s.code, s.name, s.city].some((v) => v?.toLowerCase().includes(q)))
    .sort((a, b) => rank(a) - rank(b) || a.code.localeCompare(b.code)).slice(0, limit);
}

function resolveCodes(query: string, stations: StationMatch[]): string[] {
  const q = query.trim().toLowerCase();
  const exactCode = stations.find((s) => s.code.toLowerCase() === q);
  if (exactCode) return [exactCode.code];
  const cluster = CITY_GROUPS[q];
  if (cluster) return cluster.filter((code) => stations.some((s) => s.code === code));
  const matches = matchStations(query, stations, 20);
  const exactName = matches.filter((s) => s.name?.toLowerCase() === q);
  return (exactName.length ? exactName : matches).map((s) => s.code);
}

export function searchHistoricalTimetable(
  payload: { from: string; to: string; class_code?: string },
  records: TimetableRecord[],
  stations: StationMatch[],
): RouteSearchResponse {
  const origin = resolveCodes(payload.from, stations);
  const destination = resolveCodes(payload.to, stations);
  const note = "Historical DataMeet timetable fallback — current schedule, operating days, fares and live seat availability are Not verified. Intermediate stops and nearby connections are unavailable while the main train service is offline.";
  const seen = new Set<string>();
  const trains: RouteTrain[] = [];
  const verifiedTime = (value?: string) => value && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(value) ? value : null;
  for (const row of records) {
    if (!origin.includes(row.from_station_code) || !destination.includes(row.to_station_code)) continue;
    const key = `${row.number}|${row.from_station_code}|${row.to_station_code}`;
    if (!row.number || seen.has(key)) continue;
    seen.add(key);
    const duration = typeof row.duration_h === "number" && typeof row.duration_m === "number"
      && row.duration_h >= 0 && row.duration_m >= 0 ? row.duration_h * 60 + row.duration_m : null;
    trains.push({
      train_number: row.number,
      train_name: row.name,
      board: { code: row.from_station_code, name: row.from_station_name, departure: verifiedTime(row.departure) },
      alight: { code: row.to_station_code, name: row.to_station_name, arrival: verifiedTime(row.arrival) },
      duration_minutes: duration,
      category: "direct",
      requested_class: { class: payload.class_code || "SL", score: null, reason: "Not verified" },
      note,
      why: note,
    });
  }
  trains.sort((a, b) => (a.duration_minutes ?? Infinity) - (b.duration_minutes ?? Infinity));
  return {
    source_query: payload.from,
    destination_query: payload.to,
    trains,
    direct_trains: trains,
    nearby_options: [],
    recommendation: null,
    search_summary: {
      origin_primary: origin,
      destination_primary: destination,
      direct_count: trains.length,
      alternative_count: 0,
      trains_indexed: records.length,
      note,
    },
  };
}