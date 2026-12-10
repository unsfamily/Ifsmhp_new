import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import portrait from '../../assets/images/suresh-sathyanarayanan.png';
import signature from '../../assets/images/cro-signature.png';
import { CEREMONY_EVENT_DATE, CEREMONY_PAGE_TITLE, CEREMONY_VENUE } from '../../domain/ceremonyProgramme';
import { CEREMONY_PAGE_PATH } from '../../domain/ceremonyRegistration';

const DISMISS_KEY = 'ifsmhp.award-announcement.dismissed';

function alreadyDismissed() {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

export default function AwardAnnouncementDialog() {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(() => !alreadyDismissed());

  const close = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* Private browsing can refuse storage; closing still reveals the site. */
    }
    setOpen(false);
  };

  useEffect(() => {
    const site = document.getElementById('public-site');
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    site?.setAttribute('inert', '');
    site?.setAttribute('aria-hidden', 'true');
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const items = [...panelRef.current.querySelectorAll<HTMLElement>('button, a[href]')].filter((el) => !el.hasAttribute('disabled'));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      site?.removeAttribute('inert');
      site?.removeAttribute('aria-hidden');
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center overflow-y-auto bg-forum-950/75 p-3 sm:items-center sm:p-6">
      <button type="button" className="absolute inset-0 cursor-default" aria-label="Close announcement" onClick={close} tabIndex={-1} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 my-auto w-full max-w-5xl border-2 border-brass-500 bg-white text-forum-900 shadow-[0_0_0_8px_rgba(30,62,136,0.16),0_22px_48px_rgba(1,37,89,0.22)]"
      >
        <button
          ref={closeRef}
          type="button"
          onClick={close}
          className="absolute right-3 top-3 inline-flex h-10 w-10 items-center justify-center rounded-full text-forum-900 hover:bg-forum-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-500"
          aria-label="Close announcement"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="pb-4 pl-5 pr-14 pt-5 sm:pl-8 sm:pr-16 sm:pt-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-forum-600">Announcement</p>
          <h2 id={titleId} className="mt-2 font-display text-2xl font-semibold leading-tight text-forum-900 sm:text-3xl">
            {CEREMONY_PAGE_TITLE}
          </h2>
          <p className="mt-2 text-sm font-semibold text-forum-700">
            {CEREMONY_EVENT_DATE} · {CEREMONY_VENUE}, Pune
          </p>
        </div>
        <p className="border-y-2 border-brass-500 bg-forum-900 px-5 py-5 text-center sm:px-8 sm:py-6">
          <span className="block font-display text-6xl font-semibold tabular-nums leading-none tracking-tight text-brass-100 sm:text-8xl">
            1000+
          </span>
          <span className="mt-3 block text-xs font-bold uppercase tracking-[0.22em] text-brass-100">
            Members
          </span>
          <span className="mt-2 block text-base text-white sm:text-lg">
            Research brains are now united in IFSMHP.
          </span>
        </p>
        <div className="grid gap-6 p-5 sm:p-8 md:grid-cols-[13.5rem_minmax(0,1fr)] md:gap-8 md:p-10">
          <figure className="flex justify-center md:justify-start">
            <img
              src={portrait}
              alt="Suresh Sathyanarayanan, Chief Research Officer"
              className="h-36 w-36 rounded-full object-cover sm:h-44 sm:w-44"
            />
          </figure>
          <div className="min-w-0">
            <p className="text-base leading-relaxed text-forum-700">
              A heartfelt thank you for your incredible support, encouragement, and valuable contribution towards IFSMHP registration. Your trust, commitment, and enthusiasm mean a great deal to us.
            </p>
            <p className="mt-3 text-base leading-relaxed text-forum-700">
              We sincerely appreciate your willingness to be part of this initiative and for extending your support in helping us move forward with our shared vision. Your contribution is truly valued and will play an important role in strengthening our mission and building a stronger community.
            </p>
            <img
              src={signature}
              alt="Signature of Suresh Sathyanarayanan"
              className="mt-4 h-16 w-40 object-contain object-left"
            />
            <p className="font-display text-lg font-semibold text-forum-900">Suresh Sathyanarayanan</p>
            <p className="text-sm font-semibold text-forum-700">Chief Research Officer</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={close}
                className="inline-flex items-center rounded-full bg-forum-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-forum-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-500"
              >
                Enter the site
              </button>
              <Link
                to={CEREMONY_PAGE_PATH}
                onClick={close}
                className="inline-flex items-center rounded-full border border-brass-500 px-5 py-2.5 text-sm font-semibold text-forum-900 hover:bg-brass-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-500"
              >
                Award details
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
