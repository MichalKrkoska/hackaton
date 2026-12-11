import { drainJobs } from "./pipeline.js";
import { compareAndSet } from "./store.js";

const LANE = "stockgone";
const LEASE = 95_000;
const HANDOFF_GRACE = 90_000;
const MIN_GAP = 8_000;

function pulse(now) {
  return { pulse: crypto.randomUUID(), emitted_at: now, lease_until: 0 };
}

export async function wakeWorker(context, now = Date.now()) {
  const { CreativeWorker } = context.entities;
  const [worker] = await CreativeWorker.filter({ lane: LANE }, "created_date", 1);
  if (!worker) {
    await CreativeWorker.create({ lane: LANE, ...pulse(now) });
    return { status: "started" };
  }
  if (worker.lease_until > now || worker.emitted_at + HANDOFF_GRACE > now) {
    return { status: "active" };
  }
  const updated = await compareAndSet(CreativeWorker, worker, pulse(now));
  return { status: updated ? "resumed" : "active" };
}

export async function runPulse(context, workerId, expectedPulse, options = {}) {
  const { CreativeWorker } = context.entities;
  const now = options.now ?? Date.now;
  const drain = options.drain ?? drainJobs;
  const worker = await CreativeWorker.get(workerId);
  const startedAt = now();
  if (worker?.lane !== LANE || worker.pulse !== expectedPulse || worker.lease_until > startedAt) {
    return { status: "stale" };
  }

  const claimed = await compareAndSet(CreativeWorker, worker, { lease_until: startedAt + LEASE });
  if (!claimed) return { status: "stale" };

  try {
    await drain(context, { continuous: true });
  } catch (error) {
    console.error("StockGone worker cycle:", error instanceof Error ? error.message : "Unknown error");
  }

  const handedOff = await compareAndSet(CreativeWorker, { ...worker, revision: worker.revision + 1 }, pulse(now()));
  return { status: handedOff ? "handed_off" : "stale" };
}

export async function runContinuous(context) {
  const { CreativeWorker } = context.entities;
  let [worker] = await CreativeWorker.filter({ lane: LANE }, "created_date", 1);
  if (!worker) {
    await wakeWorker(context);
    [worker] = await CreativeWorker.filter({ lane: LANE }, "created_date", 1);
  }
  if (!worker) return { status: "starting" };
  if (worker.revision > 0 && worker.emitted_at + MIN_GAP > Date.now()) {
    return { status: "recently_processed" };
  }
  return runPulse(context, worker.id, worker.pulse);
}
