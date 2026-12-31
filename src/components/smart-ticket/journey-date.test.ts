import { expect, test } from "bun:test";
import { indiaDate, validJourneyDate } from "./journey-date";

test("IST year rollover and tomorrow", () => {
  const before = Date.parse("2026-12-31T18:29:59Z");
  expect(indiaDate(0, before)).toBe("2026-12-31");
  expect(indiaDate(1, before)).toBe("2027-01-01");
  expect(indiaDate(0, before + 1000)).toBe("2027-01-01");
});

test("reject past, invalid and incomplete dates from saved routes and URLs", () => {
  for (const date of ["2026-12-31", "2027-02-29", "2027-04-31", "2027-13-01", "", "tomorrow"]) {
    expect(validJourneyDate(date, "2027-01-01")).toBe(false);
  }
  expect(validJourneyDate("2027-01-01", "2027-01-01")).toBe(true);
  expect(validJourneyDate("2028-02-29", "2027-01-01")).toBe(true);
});
