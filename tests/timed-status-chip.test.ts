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
    expect(active.label).toBe("");
    expect(active.dateTime).toBe("PT13S");
    expect(active.urgent).toBe(false);

    const urgent = formatTimedStatusSeconds(TIMED_STATUS_URGENT_SECONDS);
    expect(urgent.urgent).toBe(true);
    expect(urgent.label).toBe("3s");
  });

  test("treats near-zero as inactive", () => {
    expect(formatTimedStatusSeconds(0).active).toBe(false);
    expect(formatTimedStatusSeconds(0.00005).active).toBe(false);
    expect(formatTimedStatusSeconds(-1).label).toBe("");
  });
});

test("the icon drains before the countdown, which resets between pickups", () => {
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
    ariaRemaining: () => "Time remaining",
  });
  chip.sync(15);
  chip.sync(11);
  expect(root.dataset.spent).not.toBe("0%");
  expect(value.textContent).toBe("");
  chip.sync(10);
  expect(value.textContent).toBe("10s");
  chip.sync(3.04);
  expect(attributes.has("data-urgent")).toBe(false);
  chip.sync(2.99);
  expect(value.textContent).toBe("3s");
  expect(attributes.has("data-urgent")).toBe(true);
  chip.sync(0.01);
  expect(value.textContent).toBe("1s");
  chip.reset();
  expect(root.hidden).toBe(true);
  chip.sync(2.99);
  expect(root.hidden).toBe(false);
  expect(root.dataset.spent).toBe("0%");
  expect(attributes.has("data-urgent")).toBe(true);
});
