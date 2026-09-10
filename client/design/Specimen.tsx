import { useState } from 'react'

import { CARD_KIND_LIST, getCardKind } from '../../shared/card-kinds/index.ts'
import { Button, CardShell, Dialog, Field, Money, Select, TextArea, TextInput, Toolbar } from './index.ts'
import styles from './Specimen.module.css'

/**
 * The shelf, on one page. Temporary — day 5 replaces it with the real app.
 *
 * It exists so that "nothing invented after today" is a claim someone can check: every
 * primitive, every variant, every state, and a mock day showing the balance rail. If a screen
 * on day 7 needs something that is not on this page, that is the signal to stop and decide
 * whether it belongs in the system rather than inventing it inside a form.
 */
export function Specimen() {
  const [dialogOpen, setDialogOpen] = useState(false)

  return (
    <div className={styles.page}>
      <Toolbar title="hamrah journal — design system">
        <Button variant="ghost" size="sm">
          Ghost
        </Button>
        <Button variant="primary" size="sm">
          Primary
        </Button>
      </Toolbar>

      <div className={styles.sections}>
        <Section title="Palette" note="Profit and loss are the only saturated colours in the app.">
          <div className={styles.swatches}>
            {[
              ['--bg-page', 'page'],
              ['--bg-surface', 'surface'],
              ['--bg-raised', 'raised'],
              ['--border', 'border'],
              ['--text-secondary', 'secondary'],
              ['--text-primary', 'primary'],
              ['--profit', 'profit'],
              ['--loss', 'loss'],
            ].map(([token, label]) => (
              <div key={token} className={styles.swatch}>
                <span className={styles.chip} style={{ background: `var(${token ?? ''})` }} />
                <span className={styles.swatchLabel}>{label}</span>
              </div>
            ))}
          </div>
          <div className={styles.swatches}>
            {CARD_KIND_LIST.map((kind) => (
              <div key={kind.id} className={styles.swatch}>
                <span className={styles.chip} style={{ background: `var(--${kind.accent})` }} />
                <span className={styles.swatchLabel}>{kind.hashtag}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Type" note="Vazirmatn, self-hosted. Latin numerals in both scripts.">
          <p className={styles.type2xl}>Prop challenge · FTMO</p>
          <p className={styles.typeXl}>
            <Money minor={1_025_000} currency="USD" />
          </p>
          <p className={styles.typeLg}>Wednesday 09 September</p>
          <p>EURUSD sweeping the Asia high, then rejecting it on the retest.</p>
          <p dir="auto">صبر کردم و وارد نشدم — ۱۰ درصد ریسک برای امروز کافی است.</p>
          <p className={styles.typeSm}>Secondary text · 13px</p>
          <p className={styles.typeXs}>23:30 · M15 · 2 images</p>
        </Section>

        <Section title="Buttons">
          <div className={styles.row}>
            <Button variant="primary">Save card</Button>
            <Button variant="secondary">Cancel</Button>
            <Button variant="ghost">Edit</Button>
            <Button variant="danger">Delete account</Button>
            <Button variant="primary" disabled>
              Disabled
            </Button>
          </div>
          <div className={styles.row}>
            <Button variant="primary" size="sm">
              Small
            </Button>
            <Button variant="secondary" size="sm">
              Small
            </Button>
            <Button variant="ghost" size="sm">
              Small
            </Button>
          </div>
        </Section>

        <Section title="Fields" note="Every text control carries dir=&quot;auto&quot;.">
          <div className={styles.formGrid}>
            <Field label="Account name">
              {({ id, describedBy }) => (
                <TextInput id={id} aria-describedby={describedBy} defaultValue="Prop challenge" />
              )}
            </Field>
            <Field label="Type">
              {({ id, describedBy }) => (
                <Select id={id} aria-describedby={describedBy} defaultValue="PROP">
                  <option value="DEMO">Demo</option>
                  <option value="LIVE">Live</option>
                  <option value="PROP">Prop</option>
                </Select>
              )}
            </Field>
            <Field label="Starting balance" hint="Two decimal places, e.g. 10000.00">
              {({ id, describedBy }) => (
                <TextInput id={id} aria-describedby={describedBy} defaultValue="10000.00" />
              )}
            </Field>
            <Field label="Broker" error="Enter the broker you traded this with.">
              {({ id, describedBy, invalid }) => (
                <TextInput id={id} aria-describedby={describedBy} invalid={invalid} defaultValue="" />
              )}
            </Field>
          </div>
          <Field label="Body" hint="Persian and English align correctly in the same field.">
            {({ id, describedBy }) => (
              <TextArea
                id={id}
                aria-describedby={describedBy}
                defaultValue="Long 1.0850, stop 1.0820. صبر کردم تا کندل بسته شود."
              />
            )}
          </Field>
        </Section>

        <Section
          title="A day"
          note="The rail reprints the balance only where a Result card moved it."
        >
          <div className={styles.day}>
            <CardShell kind={getCardKind('ANALYSIS')} time="23:30" meta="M15" balance={<Money minor={1_000_000} />}>
              <p className={styles.body}>EURUSD sweeping the Asia high, then rejecting the retest.</p>
              <p className={styles.typeXs}>▣ ▣ 2 images</p>
            </CardShell>

            <CardShell kind={getCardKind('TRADE')} time="23:45" meta="H1">
              <p className={styles.body}>Long 1.0850, stop 1.0820, target the London high.</p>
            </CardShell>

            <CardShell
              kind={getCardKind('RESULT')}
              time="00:10"
              amount={<Money minor={25_000} tone="profit" signed />}
              balance={<Money minor={1_025_000} />}
            >
              <p className={styles.body}>Closed at the London high.</p>
            </CardShell>

            <CardShell
              kind={getCardKind('RESULT')}
              time="01:20"
              amount={<Money minor={7_550} tone="loss" signed />}
              balance={<Money minor={1_017_450} />}
            >
              <p className={styles.body}>Re-entered too early and got stopped.</p>
            </CardShell>

            <CardShell kind={getCardKind('NOTE')} time="01:35">
              <p className={styles.body} dir="auto">
                صبر کردم و وارد نشدم. فردا فقط لندن.
              </p>
            </CardShell>
          </div>
        </Section>

        <Section title="Dialog" note="Native <dialog>: focus trap, Esc to close, inert background.">
          <Button variant="secondary" onClick={() => { setDialogOpen(true) }}>
            Open confirmation
          </Button>
          <Dialog
            open={dialogOpen}
            title="Delete this account?"
            onClose={() => { setDialogOpen(false) }}
            footer={
              <>
                <Button variant="secondary" onClick={() => { setDialogOpen(false) }}>
                  Keep it
                </Button>
                <Button variant="danger" onClick={() => { setDialogOpen(false) }}>
                  Delete account
                </Button>
              </>
            }
          >
            <p className={styles.body}>
              This deletes 2 cards and 3 images, and the image files on disk. It cannot be undone.
            </p>
          </Dialog>
        </Section>
      </div>
    </div>
  )
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className={styles.section}>
      <header className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>{title}</h2>
        {note !== undefined && <p className={styles.sectionNote}>{note}</p>}
      </header>
      {children}
    </section>
  )
}
