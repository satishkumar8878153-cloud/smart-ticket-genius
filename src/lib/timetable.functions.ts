import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const lookupHistoricalStations = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ query: z.string().trim().min(1).max(100) }).parse(input))
  .handler(async ({ data }) => {
    const { historicalStations } = await import("./timetable.server");
    return historicalStations(data.query);
  });

export const lookupHistoricalTrains = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    from: z.string().trim().min(1).max(100),
    to: z.string().trim().min(1).max(100),
    journey_date: z.string().max(10).optional(),
    class_code: z.string().max(10).optional(),
  }).parse(input))
  .handler(async ({ data }) => {
    const { historicalSearch } = await import("./timetable.server");
    return historicalSearch(data);
  });