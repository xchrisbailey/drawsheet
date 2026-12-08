export interface Clock {
  now(): Date;
}

export interface FakeClock extends Clock {
  advanceBy(ms: number): void;
  setNow(date: Date | string): void;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

function parseDate(value: Date | string): Date {
  return typeof value === "string" ? new Date(value) : new Date(value.getTime());
}

export function createFakeClock(initial: Date | string = "2026-04-01T12:00:00.000Z"): FakeClock {
  let current = parseDate(initial);
  if (Number.isNaN(current.getTime())) {
    throw new Error(`Invalid initial clock date: ${String(initial)}`);
  }

  return {
    now: () => new Date(current.getTime()),
    advanceBy: (ms: number) => {
      current = new Date(current.getTime() + ms);
    },
    setNow: (date: Date | string) => {
      const next = parseDate(date);
      if (Number.isNaN(next.getTime())) {
        throw new Error(`Invalid clock date: ${String(date)}`);
      }
      current = next;
    },
  };
}
