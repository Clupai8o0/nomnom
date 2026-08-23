"use client";

/**
 * The fix-it surface. Opens on an entry you already logged and lets you change
 * the amount, swap the food behind an item, drop an item, or delete the whole
 * thing.
 *
 * Every correction is written back through `entries.correct`, which re-derives
 * grams and macros server-side and re-sources the item as MANUAL — your own
 * number outranks anything the model estimated. Nothing is computed here.
 */

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Unit } from "@/lib/generated/prisma/enums";
import type { EntryDetail, EntryItemDetail } from "@/lib/services";
import { trpc } from "@/lib/trpc";
import { SOURCE_LABEL, UNIT_LABEL, timeOf } from "./entry-format";
import styles from "./sheet.module.css";

/** The units worth offering by hand. The rest arrive from search or the model. */
const OFFERED: Unit[] = [Unit.G, Unit.ML, Unit.PIECE, Unit.SERVING, Unit.CUP, Unit.TBSP, Unit.OZ];

function ItemRow({ item, onChange, onRemove, busy }: {
  item: EntryItemDetail;
  onChange: (patch: { quantity?: number; unit?: Unit; foodId?: string }) => void;
  onRemove: () => void;
  busy: boolean;
})
{
  const [quantity, setQuantity] = useState(String(item.quantityInput));
  const [swapping, setSwapping] = useState(false);
  const [query, setQuery] = useState(item.name);

  const search = trpc.foods.search.useQuery(
    { query, limit: 6 },
    { enabled: swapping && query.trim().length > 1 },
  );

  const commit = () => {
    const value = Number(quantity);
    if (Number.isFinite(value) && value > 0 && value !== item.quantityInput) {
      onChange({ quantity: value });
    } else {
      setQuantity(String(item.quantityInput));
    }
  };

  return (
    <li className={styles.item}>
      <div className={styles.itemHead}>
        <span className={styles.itemName}>{item.name}</span>
        <button className={styles.remove} onClick={onRemove} disabled={busy} aria-label={`Remove ${item.name}`}>
          Remove
        </button>
      </div>

      <div className={styles.amount}>
        <input
          className={`${styles.qty} tnum`}
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={quantity}
          disabled={busy}
          aria-label={`Amount of ${item.name}`}
          onChange={(e) => setQuantity(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        <select
          className={styles.unit}
          value={item.unitInput}
          disabled={busy}
          aria-label={`Unit for ${item.name}`}
          onChange={(e) => onChange({ unit: e.target.value as Unit })}
        >
          {OFFERED.map((unit) => (
            <option key={unit} value={unit}>{UNIT_LABEL[unit]}</option>
          ))}
        </select>
        <span className={`${styles.grams} tnum`}>
          {item.grams === null ? "unresolved" : `${Math.round(item.grams)} g`}
          {item.grams !== null && ` · ${Math.round(item.nutrients.energyKcal)} kcal`}
        </span>
      </div>

      <div className={styles.itemMeta}>
        <span className={styles.chip}>{SOURCE_LABEL[item.source]}</span>
        {item.needsResolution && <span className={`${styles.chip} ${styles.chipSoft}`}>Needs a look</span>}
        <button className={styles.swap} onClick={() => setSwapping(!swapping)} disabled={busy}>
          {swapping ? "Cancel" : "Different food"}
        </button>
      </div>

      {swapping && (
        <div className={styles.swapPanel}>
          <input
            className={styles.search}
            value={query}
            autoFocus
            placeholder="Search foods"
            aria-label="Search for a different food"
            onChange={(e) => setQuery(e.target.value)}
          />
          <ul className={styles.results}>
            {search.data?.map((candidate) => (
              <li key={candidate.foodId}>
                <button
                  className={styles.result}
                  onClick={() => {
                    onChange({ foodId: candidate.foodId });
                    setSwapping(false);
                  }}
                >
                  <span className={styles.resultName}>{candidate.name}</span>
                  <span className={`${styles.resultKcal} tnum`}>
                    {Math.round(candidate.per100g.energyKcal)} kcal / 100 g
                    {candidate.yourTypicalGrams !== null && ` · you usually have ${Math.round(candidate.yourTypicalGrams)} g`}
                  </span>
                </button>
              </li>
            ))}
            {search.isFetching && <li className={styles.hint}>Searching…</li>}
            {search.data?.length === 0 && !search.isFetching && (
              <li className={styles.hint}>Nothing matched.</li>
            )}
          </ul>
        </div>
      )}
    </li>
  );
}

export function EntrySheet({ entry, timezone, onClose }: {
  entry: EntryDetail;
  timezone: string;
  onClose: () => void;
})
{
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const done = () => {
    router.refresh();
    onClose();
  };

  const onError = (e: { message: string }) => setError(e.message);
  const correct = trpc.entries.correct.useMutation({ onSuccess: () => router.refresh(), onError });
  const remove = trpc.entries.remove.useMutation({ onSuccess: done, onError });
  const busy = correct.isPending || remove.isPending;

  const patchItem = (itemId: string, patch: { quantity?: number; unit?: Unit; foodId?: string }) =>
    correct.mutate({ entryId: entry.id, patch: { items: [{ op: "update", itemId, ...patch }] } });

  return (
    <dialog ref={dialog} className={styles.sheet} onClose={onClose} onCancel={onClose}>
      <header className={styles.head}>
        <div>
          <h2 className={styles.title}>{entry.rawInput}</h2>
          <p className={`${styles.subtitle} tnum`}>
            {timeOf(entry.occurredAt, timezone)} · {Math.round(entry.totals.energyKcal)} kcal
          </p>
        </div>
        <button className={styles.close} onClick={done} aria-label="Close">Done</button>
      </header>

      <ul className={styles.items}>
        {entry.items.map((item) => (
          <ItemRow
            // Keyed by its values, not just its id: when a correction comes back
            // resolved differently than typed, the row remounts and the fields
            // show what the server actually stored.
            key={`${item.id}:${item.quantityInput}:${item.unitInput}:${item.foodId ?? ""}`}
            item={item}
            busy={busy}
            onChange={(patch) => patchItem(item.id, patch)}
            onRemove={() =>
              correct.mutate({ entryId: entry.id, patch: { items: [{ op: "remove", itemId: item.id }] } })
            }
          />
        ))}
      </ul>

      {error && <p className={styles.error} role="alert">{error}</p>}

      <footer className={styles.foot}>
        {confirming ? (
          <>
            <span className={styles.confirmText}>Delete the whole entry?</span>
            <button
              className={styles.danger}
              disabled={busy}
              onClick={() => remove.mutate({ entryId: entry.id })}
            >
              Delete
            </button>
            <button className={styles.quiet} onClick={() => setConfirming(false)}>Keep it</button>
          </>
        ) : (
          <button className={styles.quiet} onClick={() => setConfirming(true)} disabled={busy}>
            Delete entry
          </button>
        )}
      </footer>
    </dialog>
  );
}
