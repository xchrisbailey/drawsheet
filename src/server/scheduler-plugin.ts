import { runAvailabilitySchedulerTick } from "#/features/availability/availability.server.ts";
import { systemClock } from "./clock.ts";
import { getDatabase } from "./db.ts";
import { baseUrl } from "./env.ts";
import { getNotificationTransport } from "./notifications.ts";

const KEY = Symbol.for("drawsheet.scheduler.started");
const store = globalThis as Record<symbol, boolean | undefined>;

const TICK_INTERVAL_MS = 60_000;

export default function schedulerPlugin() {
  if (process.env.VITEST || store[KEY]) {
    return;
  }
  store[KEY] = true;

  let running = false;

  const executeTick = async () => {
    if (running) {
      return;
    }
    running = true;
    try {
      const { db } = getDatabase();
      await runAvailabilitySchedulerTick(db, systemClock, getNotificationTransport(), {
        baseURL: baseUrl(),
      });
    } catch {
      // Background tick retries on the next interval without crashing the server.
    } finally {
      running = false;
    }
  };

  setTimeout(() => {
    void executeTick();
  }, 5000).unref();

  setInterval(() => {
    void executeTick();
  }, TICK_INTERVAL_MS).unref();
}
