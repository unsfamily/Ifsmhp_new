import { Download } from 'lucide-react';
import {
  CEREMONY_DATE_ISO,
  CEREMONY_EVENT_DATE,
  CEREMONY_PROGRAMME_PDF,
  CEREMONY_VENUE,
  ceremonyDaySchedule,
} from '../../domain/ceremonyProgramme';

export default function CeremonyDaySchedule() {
  return (
    <section id="ceremony-programme" className="scroll-mt-28 bg-paper" aria-labelledby="ceremony-programme-heading">
      <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-6 pt-4">
          <div className="max-w-2xl">
            <h2 id="ceremony-programme-heading" className="font-display text-3xl font-semibold text-forum-900">
              Official programme
            </h2>
            <p className="mt-4 text-base leading-relaxed text-ink-muted">
              Saturday, <time dateTime={CEREMONY_DATE_ISO}>{CEREMONY_EVENT_DATE}</time>, at {CEREMONY_VENUE}, Pune.
              Registration opens at 8:00 AM. The ceremony runs from 9:00 AM to 3:00 PM IST.
            </p>
          </div>
          <a
            href={CEREMONY_PROGRAMME_PDF}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg border border-paper-border bg-paper-raised px-4 py-2.5 text-sm font-medium text-forum-900 shadow-sm hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forum-600 focus-visible:ring-offset-2"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download the official programme
            <span className="sr-only"> (PDF, opens in a new tab)</span>
          </a>
        </div>
        <ol className="mt-8 space-y-6">
          {ceremonyDaySchedule.map((block) => (
            <li key={block.numeral} className="overflow-hidden rounded-2xl border border-paper-border bg-paper-raised shadow-sm">
              <h3 className="border-b border-paper-border bg-gradient-to-r from-forum-50 to-white px-5 py-4 font-display text-xl font-semibold text-forum-900 sm:px-6">
                <span className="mr-2 text-brass-600">{block.numeral}.</span>
                {block.title}
              </h3>
              <ol className="divide-y divide-paper-border">
                {block.items.map((item) => (
                  <li key={`${block.numeral}-${item.time}`} className="grid gap-1 px-5 py-3.5 sm:grid-cols-[12.5rem_minmax(0,1fr)] sm:items-baseline sm:gap-6 sm:px-6">
                    <time className="text-sm font-medium tabular-nums text-forum-900">{item.time}</time>
                    <span className="text-sm leading-relaxed text-ink">{item.title}</span>
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
