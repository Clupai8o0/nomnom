/**
 * The public page, and the only one. Everything else here is one person's food
 * log behind a password.
 *
 * It is static: no session lookup, no database, no client bundle beyond the
 * waitlist form. Signing in is a link to /today, which sorts out for itself
 * whether you are allowed in.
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

      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <h1 className={styles.h1}>A calorie tracker with one user.</h1>
          <p className={styles.lede}>
            You log a meal by sending Claude a photo of it. That is the whole thing.
          </p>
          <p className={styles.body}>
            I built it for myself, because I was not going to type four foods into a form
            three times a day. The logging happens in the Claude app on your phone — there
            is no nomnom app to install, and if you do not use Claude, this is not for you.
            This website is where the numbers come back.
          </p>
          <ul className={styles.facts}>
            <li className={styles.fact}>One account</li>
            <li className={styles.fact}>No price</li>
            <li className={styles.fact}>No date</li>
          </ul>
          <a className={styles.jump} href="#waitlist">Tell me if you want one</a>
        </div>
        <Photo className={styles.art} />
      </section>

      <section className={`${styles.band} ${styles.flip}`}>
        <div className={styles.bandCopy}>
          <h2 className={styles.h2}>Nine kinds of chicken breast, and you pick one.</h2>
          <p className={styles.sub}>That search box is the entire reason this exists.</p>
          <p className={styles.body}>
            Every food tracker works the same way. Search the food, scroll past nine
            near-identical results, pick one, invent a serving size, then do it again for the
            other three things on the plate. Twenty-odd taps for a sandwich, three times a
            day, forever. So nomnom has no food search in it at all.
          </p>
          <div className={styles.compare}>
            <div className={styles.step}>
              <span className={styles.stepLabel}>Before</span>
              <span className={styles.stepBody}>
                Open the app, search, pick one of nine results, guess the portion. Repeat for
                every item on the plate. Repeat at every meal.
              </span>
            </div>
            <div className={styles.step}>
              <span className={styles.stepLabel}>Now</span>
              <span className={styles.stepNow}>Photo. Send.</span>
              <span className={styles.stepBody}>
                The only things you ever type: a barcode you scan, a portion you are
                correcting, and your weight.
              </span>
            </div>
          </div>
        </div>
        <Nine className={styles.art} />
      </section>

      <section className={styles.band}>
        <div className={styles.bandCopy}>
          <h2 className={styles.h2}>A model can tell rice from couscous.</h2>
          <p className={styles.sub}>
            It cannot tell how much rice you put on a plate, so it is never asked to.
          </p>
          <p className={styles.body}>
            Claude looks at the photo and says what is on it. Everything after that is
            arithmetic, and arithmetic is the one thing the model is not allowed to do.
          </p>

          <div className={styles.parts}>
            <div className={styles.part}>
              <span className={styles.partWho}>Claude — recognition</span>
              <span className={styles.partWhat}>
                Names what is on the plate, and roughly how much of it there is.
              </span>
            </div>
            <div className={styles.part}>
              <span className={styles.partWho}>The database — counting</span>
              <span className={styles.partWhat}>
                8,114 USDA foods and 14,818 portion conversions supply every calorie and
                every macro. None of them are generated.
              </span>
            </div>
            <div className={styles.part}>
              <span className={styles.partWho}>You — portion size</span>
              <span className={styles.partWhat}>
                The first time you log a food you get an estimate. Every time after that, the
                median of your own past portions — what you actually serve yourself predicts
                your plate better than a guess does.
              </span>
            </div>
            <div className={styles.part}>
              <span className={styles.partWho}>Nobody — when it will not resolve</span>
              <span className={styles.partWhat}>
                A portion that cannot be turned into grams is recorded as unknown and queued
                for you. It is never filled in with a plausible number.
              </span>
            </div>
          </div>

          <div className={styles.quote}>
            <p className={styles.quoteLine}>
              “Rice set to your usual 180 g — your median over the last nine times you logged it.”
            </p>
            <p className={styles.quoteNote}>What comes back in the chat. An example, not my dinner.</p>
          </div>
        </div>
        <Scale className={styles.art} />
      </section>

      <section className={`${styles.band} ${styles.flip}`}>
        <div className={styles.bandCopy}>
          <h2 className={styles.h2}>Missing a day is not a moral event.</h2>
          <p className={styles.sub}>The streak counts days you logged, not days you behaved.</p>
          <p className={styles.body}>
            Going over your target can never break it. Only not writing it down can. The line
            that says so comes back inside the Claude chat, where the logging happened, so
            there is nothing to open in order to collect it.
          </p>
          <ul className={styles.notes}>
            <li className={styles.note}>
              The website is quieter than that: today&rsquo;s total, what is left of it, the
              meals you logged, and fourteen days as bars with the week&rsquo;s average drawn
              over them.
            </li>
            <li className={styles.note}>
              Every meal carries a chip saying where its number came from — Estimated, Entered
              or Scanned.
            </li>
            <li className={styles.note}>
              The day rolls over at 4am, so a 1:30am snack belongs to the night before.
            </li>
            <li className={styles.note}>
              Correct a portion once and your correction outranks the estimate from then on.
            </li>
          </ul>
        </div>
        <Days className={styles.art} />
      </section>

      <section className={styles.waitlist} id="waitlist">
        <div className={styles.waitlistCopy}>
          <h2 className={styles.h2}>There is nothing to buy, and no date to give you.</h2>
          <p className={styles.body}>
            It already does its job for me. What I do not know is whether it does anything for
            anyone else, and a list of email addresses is the cheapest way to find out. If
            enough people leave one, I will build the part where other people can sign in. If
            nobody does, it stays a tracker with one user, which is a perfectly good outcome.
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
