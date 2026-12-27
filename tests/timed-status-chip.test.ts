import { describe, expect, test } from "bun:test";
import {
  TimedStatusChip,
  formatTimedStatusSeconds,
  TIMED_STATUS_URGENT_SECONDS,
} from "../src/ui/TimedStatusChip";

describe("TimedStatusChip", () => {
  test("formats active remaining seconds with urgent threshold", () => {
    const active = formatTimedStatusSeconds(12.34);
    expect(active.active).toBe(true);
    expect(active.label).toBe("12.3s");
    expect(active.dateTime).toBe("PT12.3S");
    expect(active.urgent).toBe(false);

    const urgent = formatTimedStatusSeconds(TIMED_STATUS_URGENT_SECONDS);
    expect(urgent.urgent).toBe(true);
    expect(urgent.label).toBe("3.0s");
  });

  test("treats near-zero as inactive", () => {
    expect(formatTimedStatusSeconds(0).active).toBe(false);
    expect(formatTimedStatusSeconds(0.00005).active).toBe(false);
    expect(formatTimedStatusSeconds(-1).label).toBe("");
  });
});

test("urgency crosses five seconds even when the rounded label stays unchanged", () => {
  const attributes = new Set<string>();
  const root = {
    hidden: true,
    dataset: {},
    toggleAttribute(name: string, force: boolean) {
      if (force) attributes.add(name);
      else attributes.delete(name);
    },
    removeAttribute(name: string) {
      attributes.delete(name);
    },
  } as unknown as HTMLElement;
  const value = {
    textContent: "",
    dateTime: "",
    setAttribute() {},
    removeAttribute() {},
  } as unknown as HTMLElement;
  const chip = new TimedStatusChip({
    elements: { root, value },
    shell: { dataset: {} } as HTMLElement,
    shellDatasetKey: "freeze",
    ariaRemaining: "Time remaining",
  });
  chip.sync(3.04);
  expect(attributes.has("data-urgent")).toBe(false);
  chip.sync(2.99);
  expect(value.textContent).toBe("3.0s");
  expect(attributes.has("data-urgent")).toBe(true);
  chip.reset();
  expect(root.hidden).toBe(true);
  chip.sync(2.99);
  expect(root.hidden).toBe(false);
  expect(attributes.has("data-urgent")).toBe(true);
});
