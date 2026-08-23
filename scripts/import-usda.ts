/** Thin CLI over the service. Usage: pnpm import:usda [foundation,sr_legacy] */
import "dotenv/config";
import { db } from "../lib/db";
import { importUsda, type UsdaDataset } from "../lib/services/import-usda";

async function main()
{
  const datasets = (process.argv[2]?.split(",") ?? ["foundation", "sr_legacy"]) as UsdaDataset[];
  const dryRun = process.argv.includes("--dry-run");

  const report = await importUsda({
    datasets,
    dataDir: "data/usda",
    dryRun,
    onProgress: (seen) => process.stdout.write(`\r  ${seen} rows read`),
  });

  process.stdout.write("\r\x1b[K");
  console.table({
    datasets: datasets.join("+"),
    seen: report.rowsSeen,
    upserted: report.rowsUpserted,
    "skipped (no macros)": report.rowsSkipped,
    seconds: Math.round(report.durationMs / 100) / 10,
  });
  for (const error of report.errors) {
    console.error(`! ${error}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
