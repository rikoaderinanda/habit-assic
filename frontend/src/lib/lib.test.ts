import { describe, expect, it } from "vitest";

import { withQuery } from "./api";
import { addMonths, formatDate, formatMonth, mondayIndex, relativeDay } from "./date";
import { initials, scheduleLabel } from "./labels";
import { TOTAL_AYAHS, ayahAt, formatJuzRange, juzEnd, readingLength } from "./quran";

describe("date helpers", () => {
  it("formats calendar days in Indonesian without shifting the day", () => {
    expect(formatDate("2026-09-05")).toBe("5 September 2026");
    expect(formatMonth("2026-09")).toBe("September 2026");
  });

  it("moves across year boundaries", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
  });

  it("starts weeks on Monday", () => {
    expect(mondayIndex("2026-09-28")).toBe(0);
    expect(mondayIndex("2026-09-27")).toBe(6);
  });

  it("describes upcoming days", () => {
    expect(relativeDay("2026-09-29", "2026-09-28")).toBe("besok");
    expect(relativeDay("2026-10-05", "2026-09-28")).toBe("7 hari lagi");
  });
});

describe("labels", () => {
  it("labels schedules in Indonesian", () => {
    expect(scheduleLabel([])).toBe("Setiap hari");
    expect(scheduleLabel([1, 2, 3, 4, 5, 6, 7])).toBe("Setiap hari");
    expect(scheduleLabel([1])).toBe("Setiap Senin");
    expect(scheduleLabel([4, 1])).toBe("Senin & Kamis");
    expect(scheduleLabel([1, 3, 5])).toBe("Sen, Rab, Jum");
  });

  it("builds initials from names or e-mails", () => {
    expect(initials("Ahmad Fauzi Rahman", "a@x.test")).toBe("AR");
    expect(initials(null, "budi.santoso@x.test")).toBe("BU");
    expect(initials("Citra", "c@x.test")).toBe("CI");
  });
});

describe("quran helpers (form)", () => {
  it("has 6.236 ayahs and juz boundaries", () => {
    expect(TOTAL_AYAHS).toBe(6236);
    expect(ayahAt(6237)).toEqual({ surah: 1, ayah: 1 });
    expect(juzEnd({ surah: 1, ayah: 3 })).toEqual({ surah: 2, ayah: 141 });
    expect(formatJuzRange({ surahFrom: 2, ayahFrom: 130, surahTo: 2, ayahTo: 150 })).toBe(
      "Juz 1–2",
    );
    expect(readingLength({ surahFrom: 1, ayahFrom: 1, surahTo: 2, ayahTo: 5 })).toBe(12);
  });
});

describe("withQuery", () => {
  it("skips empty values", () => {
    expect(withQuery("/api/x", { a: "1", b: "", c: undefined, d: 2 })).toBe("/api/x?a=1&d=2");
    expect(withQuery("/api/x", {})).toBe("/api/x");
  });
});
