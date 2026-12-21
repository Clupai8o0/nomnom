/**
 * The public page, and the only one. Everything else here is one person's food
 * log behind a password.
 *
 * It is static: no session lookup, no database, no client bundle beyond the
 * waitlist form. Signing in is a link to /today, which sorts out for itself
 * whether you are allowed in.
 *
 * Five sections, five different shapes. The alternating copy-left/art-right
 * rhythm this page used to have made every claim land with the same weight,
 * which is the same as landing with none. Now the picture changes size with
 * the size of the point: a sidecar in the hero, evidence inside the
 * comparison, a footnote beside the arithmetic, and the whole width for the
 * one about not breaking your streak.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Days, Nine, Photo, Scale } from "./art/plates";
import { Waitlist } from "./Waitlist";
import styles from "./landing.module.css";

const DESCRIPTION =
  "You log a meal by sending Claude a photo of it. The website is where the numbers come back.";

export const metadata: Metadata = {
  title: "nomnom — a calorie tracker with one user",
  description: DESCRIPTION,
  openGraph: {
    title: "nomnom",
    description: DESCRIPTION,
    type: "website",
  },
};

export default function Landing()
{
  return (
    <main className={styles.page}>
      <header className={styles.masthead}>
        <span className={styles.wordmark}>nomnom</span>
        <Link className={styles.signIn} href="/today">Sign in</Link>
      </header>

      {/* The headline gets the whole width rather than a column, which is the
          only way it can be set at display size and still land in two lines. */}
      <section className={styles.hero}>
        <h1 className={styles.h1}>A calorie tracker with one user.</h1>
        <div className={styles.heroBottom}>
          <div className={styles.heroCopy}>
            <p className={styles.lede}>
              You log a meal by sending Claude a photo of it. That is the whole thing.
            </p>
            <ul className={styles.facts}>
              <li className={styles.fact}>One account</li>
              <li className={styles.fact}>No price</li>
              <li className={styles.fact}>No date</li>
            </ul>
            <a className={styles.jump} href="#waitlist">Tell me if you want one</a>
          </div>
          <Photo className={styles.heroArt} />
        </div>
      </section>

      {/* Two columns that are deliberately lopsided: one of them is four words
          long, and the width is what says so. */}
      <section className={styles.compare}>
        <h2 className={styles.h2}>Nine kinds of chicken breast, and you pick one.</h2>
        <div className={styles.compareGrid}>
          <div className={styles.before}>
            <span className={styles.stepLabel}>Before</span>
            <Nine className={styles.stepArt} />
            <p className={styles.stepBody}>
              Search the food. Scroll past nine near-identical results. Pick one, guess a
              serving size. Then do it again for the other three things on the plate.
            </p>
          </div>
          <div className={styles.now}>
            <span className={styles.stepLabel}>Now</span>
            <p className={styles.stepNow}>Photo.<br />Send.</p>
            <p className={styles.stepBody}>
              The only things you ever type: a barcode, a portion you are correcting, and
              your weight.
            </p>
          </div>
        </div>
      </section>

      {/* The arithmetic. Four one-line rows, because the interesting part is
          how few parties there are and which one is allowed to give up. */}
      <section className={styles.parts}>
        <h2 className={styles.h2}>A model can tell rice from couscous. It cannot tell how much.</h2>
        <dl className={styles.partList}>
          <div className={styles.part}>
            <dt className={styles.partWho}>Claude</dt>
            <dd className={styles.partWhat}>Names what is on the plate.</dd>
          </div>
          <div className={styles.part}>
            <dt className={styles.partWho}>The database</dt>
            <dd className={styles.partWhat}>
              Counts it. 8,114 USDA foods, none of them generated.
            </dd>
          </div>
          <div className={styles.part}>
            <dt className={styles.partWho}>You</dt>
            <dd className={styles.partWhat}>
              Set the portion, without typing it. After the first time it uses the median of
              what you actually serve yourself.
            </dd>
          </div>
          <div className={styles.part}>
            <dt className={styles.partWho}>Nobody</dt>
            <dd className={styles.partWhat}>
              What will not convert to grams stays unknown and comes back to you. It is never
              filled in with a plausible number.
            </dd>
          </div>
        </dl>
        {/* The picture belongs here rather than beside the heading: the quote
            is about a portion, and the plate is a kitchen scale. */}
        <div className={styles.evidence}>
          <div className={styles.quote}>
            <p className={styles.quoteLine}>
              &ldquo;Rice set to your usual 180 g, your median over the last nine times you
              logged it.&rdquo;
            </p>
            <p className={styles.quoteNote}>What comes back in the chat. An example, not my dinner.</p>
          </div>
          <Scale className={styles.partsArt} />
        </div>
      </section>

      {/* The full width, once. This is the claim the whole reward loop rests
          on, so it gets the only picture on the page with nothing beside it. */}
      <section className={styles.streak}>
        <h2 className={styles.h2Wide}>Missing a day is not a moral event.</h2>
        <p className={styles.streakLine}>
          The streak counts days you logged, not days you behaved. Going over your target can
          never break it.
        </p>
        <Days className={styles.streakArt} />
      </section>

      <section className={styles.waitlist} id="waitlist">
        <div className={styles.waitlistCopy}>
          <h2 className={styles.h2}>There is nothing to buy, and no date to give you.</h2>
          <p className={styles.body}>
            It already does its job for me. Whether it does anything for anyone else is the
            part I do not know, and a list of email addresses is the cheapest way to find out.
          </p>
          <p className={styles.small}>One email, and only if something actually changes.</p>
        </div>
        <Waitlist />
      </section>

      <footer className={styles.footer}>
        <span>Food data from USDA FoodData Central and Open Food Facts.</span>
        <Link href="/today">Sign in</Link>
      </footer>
    </main>
  );
}
