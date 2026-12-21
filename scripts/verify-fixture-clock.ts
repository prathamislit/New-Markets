import { mock } from "node:test";

const wallClock = new Date(process.env.REPLAY_WALL_TIME ?? "");
if (!Number.isFinite(wallClock.getTime())) {
  throw new Error("REPLAY_WALL_TIME must set the fixture process wall clock");
}

mock.timers.enable({ apis: ["Date"], now: wallClock });
