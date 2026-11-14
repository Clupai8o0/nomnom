import { LogWeightRequest, PhotoInput } from "@/lib/contract";
import type { LogWeightResponse, WeighIn, WeightReading } from "@/lib/contract";
import type { WeightLog } from "@/lib/generated/prisma/client";
import { readScale, type RawScale } from "./ai";
import { enqueueWeightUpsert } from "./glowup";
import { withLoggingReward } from "./logging";
import { fromDateColumn, localDateFor, notAhead, toDateColumn } from "./time";
import type { Actor } from "./types";

export function scaleToKg(reading: RawScale): WeightReading
{
  if (reading.value === null || reading.unit === null || !Number.isFinite(reading.value) || reading.value <= 0) {
    return { kg: null, shownAs: reading.shownAs };
  }
  const factor = reading.unit === "lb" ? 0.45359237 : reading.unit === "st" ? 6.35029318 : 1;
  const kg = Math.round(reading.value * factor * 10) / 10;
  return { kg: kg > 0 ? kg : null, shownAs: reading.shownAs };
}

export async function readWeight(_actor: Actor, photo: PhotoInput): Promise<WeightReading>
{
  return scaleToKg(await readScale(PhotoInput.parse(photo)));
}

export function toWeighIn(row: WeightLog): WeighIn
{
  return { id: row.id, kg: row.kg, measuredAt: row.measuredAt.toISOString(), localDate: fromDateColumn(row.localDate) };
}

export async function logWeight(actor: Actor, request: LogWeightRequest): Promise<LogWeightResponse>
{
  const req = LogWeightRequest.parse(request);
  const { record, reward } = await withLoggingReward(actor,
    (tx) => tx.weightLog.findFirst({ where: { userId: actor.userId, clientRequestId: req.clientRequestId, deletedAt: null } }),
    async (tx) => {
      const measuredAt = notAhead(new Date(req.measuredAt));
      const row = await tx.weightLog.create({ data: {
        userId: actor.userId, measuredAt, localDate: toDateColumn(localDateFor(actor, measuredAt)),
        kg: req.kg, source: req.fromPhoto ? "PHOTO" : "MANUAL", clientRequestId: req.clientRequestId,
      } });
      await enqueueWeightUpsert(tx, actor.userId, row);
      return row;
    });
  return { weighIn: toWeighIn(record), reward };
}
