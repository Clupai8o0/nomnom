"use client";

/**
 * The tappable list. It holds only the id of the open entry, never a copy of
 * it — the entry itself keeps arriving from the server, so a correction shows
 * up here as soon as the page refreshes rather than needing its own copy kept
 * in step.
 */

import { useState } from "react";
import type { EntryDetail } from "@/lib/services";
import { EntrySheet } from "./EntrySheet";
import { SOURCE_LABEL, dayOf, timeOf, titleOf } from "./entry-format";
import styles from "./app.module.css";

export function EntryList({ entries, timezone, showDate = false }: {
  entries: EntryDetail[];
  timezone: string;
  showDate?: boolean;
})
{
  const [openId, setOpenId] = useState<string | null>(null);
  const open = entries.find((entry) => entry.id === openId) ?? null;

  return (
    <>
      <div className={styles.rows}>
        {entries.map((entry) => (
          <button key={entry.id} className={styles.row} onClick={() => setOpenId(entry.id)}>
            <span className={styles.rowMain}>
              <span className={styles.rowTitle}>{titleOf(entry)}</span>
              <span className={styles.rowMeta}>
                <span className="tnum">
                  {showDate && `${dayOf(entry.localDate, timezone)} · `}
                  {timeOf(entry.occurredAt, timezone)}
                </span>
                <span className={styles.chip}>{SOURCE_LABEL[entry.source]}</span>
                {entry.items.some((item) => item.needsResolution) && (
                  <span className={`${styles.chip} ${styles.chipSoft}`}>Needs a look</span>
                )}
              </span>
            </span>
            <span className={`${styles.rowKcal} tnum`}>{Math.round(entry.totals.energyKcal)}</span>
          </button>
        ))}
      </div>

      {open && <EntrySheet entry={open} timezone={timezone} onClose={() => setOpenId(null)} />}
    </>
  );
}
