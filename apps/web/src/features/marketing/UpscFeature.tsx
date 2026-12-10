import Link from 'next/link';
import styles from './UpscFeature.module.css';

const points = [
  'GS Paper I and CSAT mocks on the official Prelims pattern',
  'Negative marking applied the way the real paper does',
  'Every question checked by a subject reviewer before it goes live',
] as const;

/**
 * UPSC spotlight (owner: UPSC is the main focus). A navy banner that sits above the other
 * exams on the homepage and at the top of the Exams page. No counts or dates: those come
 * from the catalogue once UPSC tests are published.
 */
export function UpscFeature({
  cta,
  note,
  as: Heading = 'h2',
  large = false,
}: {
  cta: { href: string; label: string };
  note?: string;
  as?: 'h2' | 'h3';
  large?: boolean;
}) {
  return (
    <section id="upsc" className={`on-inverse ${styles.banner} ${large ? styles.large : ''}`} aria-labelledby="upsc-title">
      <div className={styles.copy}>
        <span className={styles.badge}>
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" fill="currentColor" />
          </svg>
          Our main focus
        </span>
        <Heading id="upsc-title" className={styles.title}>
          UPSC Civil Services
        </Heading>
        <p className={styles.lead}>
          Prelims mock tests written by examiners who know the exam, reviewed before you see them, with results that
          show exactly where to improve.
        </p>
        <ul className={styles.points}>
          {points.map((p) => (
            <li key={p}>
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {p}
            </li>
          ))}
        </ul>
        <div className={styles.actions}>
          <Link href={cta.href} className="btn btn-accent btn-lg">
            {cta.label}
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h14m-5-5 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
          {note ? <span className={styles.note}>{note}</span> : null}
        </div>
      </div>
      <svg className={styles.art} viewBox="0 0 220 220" aria-hidden="true">
        <circle cx="110" cy="110" r="96" fill="none" stroke="var(--sky-300)" strokeWidth="2" strokeDasharray="4 8" />
        <circle cx="110" cy="110" r="70" fill="var(--navy-700)" stroke="var(--sky-300)" strokeWidth="2" />
        <rect x="70" y="70" width="80" height="80" rx="18" fill="var(--sky-300)" transform="rotate(-12 110 110)" />
        <text x="110" y="119" textAnchor="middle" fill="var(--navy-900)" fontSize="24" fontWeight="700" letterSpacing="1">
          UPSC
        </text>
      </svg>
    </section>
  );
}
