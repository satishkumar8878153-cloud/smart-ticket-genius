import { matchStations, searchHistoricalTimetable, type TimetableRecord } from "./timetable";
import type { StationMatch } from "./api";

type Dataset = { records: TimetableRecord[]; stations: StationMatch[] };
let cached: { value: Dataset; expires: number } | undefined;
let pending: Promise<Dataset> | undefined;

async function fetchSource(file: string): Promise<{ features: { properties: Record<string, unknown> }[] }> {
  const response = await fetch(`https://raw.githubusercontent.com/datameet/railways/master/${file}.json`, {
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw new Error("Historical timetable is unavailable. Please try again later.");
  const data = await response.json() as { features?: { properties: Record<string, unknown> }[] };
  if (!Array.isArray(data.features) || data.features.length === 0) {
    throw new Error("Historical timetable is unavailable. Please try again later.");
  }
  return { features: data.features };
}

async function dataset(): Promise<Dataset> {
  if (cached && cached.expires > Date.now()) return cached.value;
  if (pending) return pending;
  pending = (async () => {
    const [trains, stationData] = await Promise.all([fetchSource("trains"), fetchSource("stations")]);
    const records = trains.features.map((f) => f.properties).filter((p) =>
      typeof p.number === "string" && typeof p.from_station_code === "string" && typeof p.to_station_code === "string",
    ) as TimetableRecord[];
    const stations: StationMatch[] = stationData.features.flatMap(({ properties: p }) =>
      typeof p.code === "string" ? [{ code: p.code, name: typeof p.name === "string" ? p.name : null }] : [],
    );
    const value = { records, stations };
    cached = { value, expires: Date.now() + 60 * 60 * 1000 };
    return value;
  })();
  try { return await pending; }
  catch { throw new Error("Historical timetable is unavailable. Please try again later."); }
  finally { pending = undefined; }
}

export async function historicalStations(query: string) {
  return matchStations(query, (await dataset()).stations);
}

export async function historicalSearch(payload: { from: string; to: string; class_code?: string }) {
  const { records, stations } = await dataset();
  return searchHistoricalTimetable(payload, records, stations);
}