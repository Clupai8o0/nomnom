/**
 * Regenerates the Better Auth block at the bottom of prisma/schema.prisma.
 *
 * Better Auth's table shape is defined by the plugins in lib/auth.ts, not by
 * us, and its CLI does not yet ship for 1.7. So we ask the library itself what
 * it needs and print Prisma models for it. Add a plugin, run this, paste the
 * output over the block below the "Better Auth" banner, then `prisma format`.
 *
 *   pnpm tsx scripts/auth-schema.ts
 */

import "dotenv/config";
import { getSchema } from "better-auth/db";
import { auth } from "@/lib/auth";

type Field = {
  type: string;
  required?: boolean;
  unique?: boolean;
  index?: boolean;
  defaultValue?: unknown;
  bigint?: boolean;
  references?: { model: string; field: string; onDelete?: string };
};

const PRISMA_TYPE: Record<string, string> = {
  string: "String",
  boolean: "Boolean",
  date: "DateTime",
  number: "Int",
  // Better Auth's Prisma adapter stringifies JSON values, so json is a text column.
  json: "String",
  "string[]": "String[]",
};

/** The relation field is named after what it points at, not after its column. */
const RELATION_FIELD: Record<string, string> = {
  userId: "user",
  clientId: "client",
  sessionId: "session",
  resourceId: "resource",
  refreshId: "refresh",
};

const ON_DELETE: Record<string, string> = { cascade: "Cascade", "set null": "SetNull" };

/** User is hand-written — it carries timezone and rollover hour. */
const HAND_WRITTEN = new Set(["user"]);

function pascal(name: string): string
{
  return name[0].toUpperCase() + name.slice(1);
}

function snake(name: string): string
{
  return name.replace(/(?<!^)(?=[A-Z])/g, "_").toLowerCase();
}

async function main()
{
  const schema = getSchema(auth.options) as Record<string, { fields: Record<string, Field> }>;
  const backRelations = new Map<string, string[]>();
  const models: string[] = [];

  for (const [table, def] of Object.entries(schema)) {
    if (HAND_WRITTEN.has(table)) {
      continue;
    }
    const lines = [`model ${pascal(table)} {`, "  id String @id @default(cuid())"];
    const indexes: string[] = [];

    for (const [name, field] of Object.entries(def.fields)) {
      const type = field.bigint ? "BigInt" : PRISMA_TYPE[field.type];
      const list = type.endsWith("[]");
      const attrs: string[] = [];
      if (list) {
        // Prisma demands a value for every list field on create; the adapter omits empties.
        attrs.push("@default([])");
      }
      if (field.unique) {
        attrs.push("@unique");
      }
      if (typeof field.defaultValue === "boolean") {
        attrs.push(`@default(${field.defaultValue})`);
      }
      lines.push(`  ${name} ${type}${list || field.required ? "" : "?"} ${attrs.join(" ")}`.trimEnd());

      if (field.index) {
        indexes.push(`  @@index([${name}])`);
      }
      if (field.references) {
        const target = pascal(field.references.model);
        const relField = RELATION_FIELD[name] ?? `${name}Ref`;
        const relName = `${pascal(table)}_${relField}`;
        const onDelete = field.references.onDelete ? `, onDelete: ${ON_DELETE[field.references.onDelete]}` : "";
        lines.push(`  ${relField} ${target}${field.required ? "" : "?"} @relation("${relName}", fields: [${name}], references: [${field.references.field}]${onDelete})`);
        const back = backRelations.get(target) ?? [];
        back.push(`  ${table}s ${pascal(table)}[] @relation("${relName}")`);
        backRelations.set(target, back);
      }
    }

    lines.push(...indexes, `  @@map("${snake(table)}")`, "}");
    models.push(lines.join("\n"));
  }

  console.log(models.join("\n\n"));
  console.log("\n// Back-relations — paste each block into the model it names.");
  for (const [model, lines] of backRelations) {
    console.log(`// ${model}:`);
    console.log(lines.map((l) => `//${l}`).join("\n"));
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
