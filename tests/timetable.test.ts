import { describe, expect, test } from "bun:test";
import { matchStations, searchHistoricalTimetable } from "../src/lib/timetable";

// Literal published DataMeet record, not generated railway inventory.
const record = {
  number: "04601", name: "Jammu Tawi Udhampur Special",
  from_station_code: "JAT", to_station_code: "UHP",
  departure: "10:40:00", arrival: "12:15:00", duration_h: 1, duration_m: 35,
};
const stations = [{ code: "JAT", name: "Jammu Tawi" }, { code: "UHP", name: "Udhampur" }];
describe("honest timetable recovery", () => {
  test("only returns route records from the supplied source", () => {
    expect(searchHistoricalTimetable({ from: "JAT", to: "UHP" }, [record], stations).trains[0]?.train_number).toBe("04601");
    expect(searchHistoricalTimetable({ from: "UHP", to: "JAT" }, [record], stations).trains).toEqual([]);
  });
  test("never invents availability or confirmation percentages", () => {
    const result = searchHistoricalTimetable({ from: "JAT", to: "UHP" }, [record], stations);
    expect(result.trains[0]?.classes).toBeUndefined();
    expect(result.trains[0]?.requested_class?.score).toBeNull();
    expect(result.recommendation).toBeNull();
  });
  test("missing operational data stays unknown", () => {
    const result = searchHistoricalTimetable({ from: "JAT", to: "UHP" }, [{ ...record, duration_h: undefined }], stations);
    expect(result.trains[0]?.duration_minutes).toBeNull();
    expect(result.trains[0]?.stops_between).toBeUndefined();
    expect(result.trains[0]?.alight.day_offset).toBeUndefined();
  });
  test("station search prioritizes actual exact station codes", () => {
    expect(matchStations("jat", stations)[0]?.code).toBe("JAT");
    expect(matchStations("nonexistent", stations)).toEqual([]);
  });
});