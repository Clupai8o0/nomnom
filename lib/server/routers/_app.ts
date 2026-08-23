/**
 * The PWA's door onto the service layer. Every handler is a validate-and-call.
 * If one of these grows a second statement of logic, that logic belongs in
 * lib/services, because the MCP server needs it too.
 */

import { z } from "zod";
import { Confidence, ItemSource, MealType, Unit } from "@/lib/generated/prisma/enums";
import * as svc from "@/lib/services";
import { procedure, router } from "../trpc";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

const logItem = z.object({
  foodId: z.string().optional(),
  freeText: z.string().optional(),
  quantity: z.number().positive(),
  unit: z.enum(Unit),
  source: z.enum(ItemSource),
});

export const appRouter = router({
  foods: router({
    search: procedure
      .input(z.object({ query: z.string().min(2), limit: z.number().int().min(1).max(50).optional(), wholeFoodsOnly: z.boolean().optional() }))
      .query(({ ctx, input }) => svc.searchFoods(ctx.actor, input)),

    barcode: procedure
      .input(z.object({ code: z.string().min(6) }))
      .query(({ ctx, input }) => svc.lookupBarcode(ctx.actor, input.code)),

    byId: procedure
      .input(z.object({ foodId: z.string() }))
      .query(({ ctx, input }) => svc.getFood(ctx.actor, input.foodId)),
  }),

  history: router({
    usuals: procedure
      .input(z.object({ limit: z.number().int().min(1).max(25).optional(), windowDays: z.number().int().optional(), atTimeOfDay: z.string().optional() }).optional())
      .query(({ ctx, input }) => svc.getMyUsuals(ctx.actor, input ?? {})),

    recent: procedure
      .input(z.object({ limit: z.number().int().min(1).max(50).optional() }).optional())
      .query(({ ctx, input }) => svc.getRecentFoods(ctx.actor, input ?? {})),
  }),

  entries: router({
    log: procedure
      .input(z.object({
        items: z.array(logItem).min(1),
        rawInput: z.string().min(1),
        occurredAt: z.string().optional(),
        mealType: z.enum(MealType).nullish(),
        photoNote: z.string().optional(),
        confidenceHint: z.enum(Confidence).optional(),
        clientRequestId: z.string().optional(),
      }))
      .mutation(({ ctx, input }) => svc.logMeal(ctx.actor, input)),

    correct: procedure
      .input(z.object({
        entryId: z.string(),
        patch: z.object({
          occurredAt: z.string().optional(),
          mealType: z.enum(MealType).nullish(),
          items: z.array(z.union([
            z.object({ op: z.literal("update"), itemId: z.string(), foodId: z.string().optional(), quantity: z.number().positive().optional(), unit: z.enum(Unit).optional() }),
            z.object({ op: z.literal("add"), item: logItem }),
            z.object({ op: z.literal("remove"), itemId: z.string() }),
          ])).optional(),
        }),
      }))
      .mutation(({ ctx, input }) => svc.correctEntry(ctx.actor, input.entryId, input.patch)),

    remove: procedure
      .input(z.object({ entryId: z.string() }))
      .mutation(({ ctx, input }) => svc.deleteEntry(ctx.actor, input.entryId)),

    byId: procedure
      .input(z.object({ entryId: z.string() }))
      .query(({ ctx, input }) => svc.getEntry(ctx.actor, input.entryId)),

    needsALook: procedure
      .input(z.object({ limit: z.number().int().optional(), since: isoDate.optional() }).optional())
      .query(({ ctx, input }) => svc.listLowConfidence(ctx.actor, input ?? {})),
  }),

  day: procedure
    .input(z.object({ date: isoDate.optional() }).optional())
    .query(({ ctx, input }) => svc.getDay(ctx.actor, input?.date ?? svc.todayFor(ctx.actor))),

  range: procedure
    .input(z.object({ from: isoDate, to: isoDate }))
    .query(({ ctx, input }) => svc.getRange(ctx.actor, input.from, input.to)),

  momentum: procedure
    .input(z.object({ asOf: isoDate.optional() }).optional())
    .query(({ ctx, input }) => svc.getMomentum(ctx.actor, input ?? {})),

  targets: router({
    get: procedure
      .input(z.object({ on: isoDate.optional() }).optional())
      .query(({ ctx, input }) => svc.getTargets(ctx.actor, input?.on)),

    set: procedure
      .input(z.object({ energyKcal: z.number().positive(), protein: z.number().optional(), carbs: z.number().optional(), fat: z.number().optional(), effectiveFrom: isoDate.optional() }))
      .mutation(({ ctx, input }) => svc.setTargets(ctx.actor, input)),
  }),

  weight: router({
    log: procedure
      .input(z.object({ kg: z.number().positive(), measuredAt: z.string().optional(), note: z.string().optional() }))
      .mutation(({ ctx, input }) => svc.logWeight(ctx.actor, input)),

    range: procedure
      .input(z.object({ from: isoDate, to: isoDate }))
      .query(({ ctx, input }) => svc.getWeightRange(ctx.actor, input.from, input.to)),
  }),
});

export type AppRouter = typeof appRouter;
