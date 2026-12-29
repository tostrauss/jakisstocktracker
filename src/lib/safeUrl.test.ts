import { describe, expect, it } from "vitest";
import { safeHttpsUrl } from "./safeUrl.ts";

describe("safeHttpsUrl", () => {
  it("lässt https durch", () => {
    expect(safeHttpsUrl("https://example.org/a?b=1")).toBe("https://example.org/a?b=1");
  });

  it.each([
    "http://example.org",
    "javascript:alert(1)",
    " JaVaScRiPt:alert(1)",
    "data:text/html,x",
    "https://user:pass@example.org",
    "//example.org",
    "",
  ])("sperrt %j", (url) => {
    expect(safeHttpsUrl(url)).toBeNull();
  });
});
