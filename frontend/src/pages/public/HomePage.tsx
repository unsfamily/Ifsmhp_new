import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Users,
  HeartHandshake,
  ShieldCheck,
  DollarSign,
  Globe2,
  IdCard,
  BookOpen,
  Lightbulb,
  GraduationCap,
  Target,
  Rocket,
  ArrowRight,
  FileText,
  ChevronLeft,
  ChevronRight,
  Award,
  Calendar,
  Sparkles,
} from 'lucide-react';
import Section from '../../components/common/Section';
import Button from '../../components/common/Button';
import GallerySection from '../../components/gallery/GallerySection';
import { homeCarouselImageUrl, publicApi, type PublicMemberComposition } from '../../api/public';
import {
  CEREMONY_EVENT_DATE,
  CEREMONY_PAGE_TITLE,
  CEREMONY_VENUE,
  ceremonyProgramme,
} from '../../domain/ceremonyProgramme';
import { CEREMONY_GALLERY_PATH, CEREMONY_INFORMATION_PATH, CEREMONY_NOMINATE_PATH, CEREMONY_PAGE_PATH } from '../../domain/ceremonyRegistration';

import ceremonyConclave01 from '../../assets/images/carousel/laureates-conclave-01.jpg';
import ceremonyConclave02 from '../../assets/images/carousel/laureates-conclave-02.jpg';
import ceremonyConclave03 from '../../assets/images/carousel/laureates-conclave-03.jpg';
import logoImg from '../../assets/images/logo.webp';

const countFormat = new Intl.NumberFormat('en-US');
const statTarget = (value: string) => Number(value.replace(/[^0-9]/g, ''));
const formatStatValue = (number: number, source: string) =>
  `${countFormat.format(number)}${source.trim().endsWith('+') ? '+' : ''}`;

const HOME_STATS_REFRESH_MS = 60_000;
const RESEARCH_SCHOLARS_STAT = 400;
const MENTAL_HEALTH_PROFESSIONALS_STAT = 300;
const MEMBERSHIP_TARGET_2027 = 2000;

function homeStatCards(composition: PublicMemberComposition) {
  return [
    { value: countFormat.format(composition.total), label: 'Global Members', icon: Users },
    { value: countFormat.format(RESEARCH_SCHOLARS_STAT), label: 'Research Scholars & Scientists', icon: GraduationCap },
    { value: countFormat.format(MENTAL_HEALTH_PROFESSIONALS_STAT), label: 'Mental Health Professionals', icon: HeartHandshake },
    { value: countFormat.format(MEMBERSHIP_TARGET_2027), label: 'Target Members by 2027', icon: Target },
  ];
}

const memberBenefits = [
  {
    icon: HeartHandshake,
    title: 'Moral Support',
    desc: 'Connect with peers who understand your research journey through every challenge.',
  },
  {
    icon: ShieldCheck,
    title: 'Official Support',
    desc: 'Institutional backing and credibility that lend authority to your projects.',
  },
  {
    icon: DollarSign,
    title: 'Funding Support',
    desc: 'Access to research grants, financial resources, and funding connections.',
  },
  {
    icon: Globe2,
    title: 'Global Platform',
    desc: 'Showcase your work to an international audience of researchers and professionals.',
  },
  {
    icon: IdCard,
    title: 'Unique Professional ID',
    desc: 'Official recognition and membership credentials that set you apart.',
  },
];

const publicBenefits = [
  {
    icon: BookOpen,
    title: 'Access to Research',
    desc: 'Read cutting-edge research papers and articles from leading experts.',
  },
  {
    icon: Lightbulb,
    title: 'Scientific Insights',
    desc: 'Evidence-based opinions on products and services that matter to you.',
  },
  {
    icon: GraduationCap,
    title: 'Educational Resources',
    desc: 'Stay informed with expert perspectives from trusted professionals.',
  },
];

interface HomeBannerSlide {
  id: string;
  eyebrow: { icon: typeof Globe2; label: string };
  title: string;
  highlightWord: string;
  lead: string;
  chips: Array<{ label: string; value?: string }>;
  gradientOverlay: string;
  ctas: Array<{
    to: string;
    label: string;
    variant: 'primary' | 'outline';
    icon?: typeof ArrowRight;
  }>;
}

const HOME_BANNERS: HomeBannerSlide[] = [
  {
    id: 'home-banner-awards-2026',
    eyebrow: { icon: Award, label: CEREMONY_PAGE_TITLE },
    title: 'Second International IFSMHP Awards Ceremony 2026',
    highlightWord: 'IFSMHP Awards',
    lead: `${ceremonyProgramme.totalLabel}. The ceremony is on ${CEREMONY_EVENT_DATE} at ${CEREMONY_VENUE}, Pune.`,
    chips: [
      { label: 'Date', value: CEREMONY_EVENT_DATE },
      { label: 'Venue', value: 'Pune' },
      { label: 'Recipients', value: '75 awards' },
    ],
    gradientOverlay: 'from-forum-950/46 via-brass-950/10 to-transparent',
    ctas: [
      { to: CEREMONY_PAGE_PATH, label: 'Ceremony details', variant: 'primary', icon: ArrowRight },
      { to: CEREMONY_INFORMATION_PATH, label: 'Award information', variant: 'outline', icon: Sparkles },
    ],
  },
  {
    id: 'home-banner-award-categories',
    eyebrow: { icon: Calendar, label: 'Nominations open' },
    title: '25 commemorative categories across Senior, Mid-career, and Young divisions',
    highlightWord: '25 commemorative categories',
    lead: 'Nominate distinguished contributors across scientific, medical, economic, literary, and social-impact fields for independent review.',
    chips: [
      { label: 'Categories', value: '25 disciplines' },
      { label: 'Divisions', value: '3 levels' },
      { label: 'Total', value: '75 recipients' },
    ],
    gradientOverlay: 'from-forum-950/48 via-forum-900/10 to-transparent',
    ctas: [
      { to: CEREMONY_NOMINATE_PATH, label: 'Submit a nomination', variant: 'primary', icon: ArrowRight },
      { to: CEREMONY_INFORMATION_PATH, label: 'Eligibility & evaluation', variant: 'outline', icon: FileText },
    ],
  },
  {
    id: 'home-banner-award-venue',
    eyebrow: { icon: Globe2, label: 'Pune ceremony' },
    title: `${CEREMONY_VENUE} · ${CEREMONY_EVENT_DATE}`,
    highlightWord: CEREMONY_VENUE,
    lead: 'Join delegates, student poster presenters, and nominators at Azam Campus for the Second International IFSMHP Awards Ceremony.',
    chips: [
      { label: 'Hall', value: 'Azam Campus' },
      { label: 'City', value: 'Pune' },
      { label: 'Year', value: '2026' },
    ],
    gradientOverlay: 'from-forum-950/50 via-forum-950/12 to-transparent',
    ctas: [
      { to: CEREMONY_PAGE_PATH, label: 'Register interest', variant: 'primary', icon: ArrowRight },
      { to: CEREMONY_GALLERY_PATH, label: 'Previous event gallery', variant: 'outline', icon: Sparkles },
    ],
  },
];

interface CarouselPhoto {
  id: string;
  src: string;
  alt: string;
  focusPosition?: string;
}

const BUILTIN_CAROUSEL: CarouselPhoto[] = [
  {
    id: 'laureates-conclave-01',
    src: ceremonyConclave01,
    alt: 'Laureates holding plaques on stage at the International Laureates Recognition Conclave',
    focusPosition: '50% 42%',
  },
  {
    id: 'laureates-conclave-02',
    src: ceremonyConclave02,
    alt: 'Certificate presentation at the International Laureates Recognition Conclave',
    focusPosition: '50% 40%',
  },
  {
    id: 'laureates-conclave-03',
    src: ceremonyConclave03,
    alt: 'Laureates and guests on the full stage at the International Laureates Recognition Conclave',
    focusPosition: '50% 48%',
  },
];

/** Home hero always shows at most three photographs with the award banners. */
const HOME_CAROUSEL_LIMIT = 3;

function useCarouselPhotos() {
  const [photos, setPhotos] = useState<CarouselPhoto[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    publicApi.homeCarousel(controller.signal)
      .then(carousel => {
        if (controller.signal.aborted) return;
        const curated = carousel.slice(0, HOME_CAROUSEL_LIMIT).map(item => ({
          id: item.id,
          src: homeCarouselImageUrl(item.imageUrl),
          alt: item.altText || 'IFSMHP award ceremony photograph',
          focusPosition: '50% 40%' as const,
        }));
        // Prefer the three built-in award ceremony photos when admins have not
        // curated a home carousel. Do not pull the full award-event gallery here.
        setPhotos(curated.length ? curated : []);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPhotos([]);
      });
    return () => controller.abort();
  }, []);
  return photos && photos.length ? photos : BUILTIN_CAROUSEL;
}

const TRIANGLE_SVG =
  "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='0.4'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")";

export default function HomePage() {
  const photos = useCarouselPhotos();
  const slides = useMemo(() => photos.map((photo, index) => {
    const effect = HOME_BANNERS[index % HOME_BANNERS.length]!;
    return { ...effect, id: photo.id, bgImage: photo.src, alt: photo.alt, focusPosition: photo.focusPosition ?? '50% 40%' };
  }), [photos]);
  const [bannerIndex, setBannerIndex] = useState(0);
  const [bannerHover, setBannerHover] = useState(false);
  const [loadedSlides, setLoadedSlides] = useState<number[]>(() => [0]);

  useEffect(() => {
    setBannerIndex(index => (slides.length ? index % slides.length : 0));
  }, [slides.length]);

  useEffect(() => {
    if (!slides.length) return;
    const upcoming = (bannerIndex + 1) % slides.length;
    setLoadedSlides((current) => {
      if (current.includes(bannerIndex) && current.includes(upcoming)) return current;
      return Array.from(new Set([...current, bannerIndex, upcoming]));
    });
  }, [bannerIndex, slides.length]);

  useEffect(() => {
    if (bannerHover || slides.length < 2) return;
    const t = window.setInterval(() => {
      setBannerIndex((i) => (i + 1) % slides.length);
    }, 7000);
    return () => window.clearInterval(t);
  }, [bannerHover, slides.length]);

  const goPrev = () => setBannerIndex((i) => (i - 1 + slides.length) % slides.length);
  const goNext = () => setBannerIndex((i) => (i + 1) % slides.length);

  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none fixed right-2 top-[calc(5rem+var(--public-notice-height,0px))] z-40 sm:right-4 sm:top-[calc(6rem+var(--public-notice-height,0px))] lg:right-7"
      >
        <span className="inline-flex items-center justify-center rounded-xl bg-white/60 px-1 py-1 shadow-[0_4px_14px_-4px_rgba(20,29,27,0.45)] ring-1 ring-inset ring-white/80 backdrop-blur-sm sm:rounded-2xl sm:px-1.5 sm:py-1.5 lg:rounded-2xl lg:px-2 lg:py-2">
          <img
            src={logoImg}
            alt=""
            aria-hidden
            className="block w-[92px] object-contain sm:w-[125px] lg:w-[135px]"
          />
        </span>
      </div>
      <section
        aria-label="IFSMHP home banner carousel"
        aria-roledescription="carousel"
        aria-live="polite"
        className="relative overflow-hidden"
        onMouseEnter={() => setBannerHover(true)}
        onMouseLeave={() => setBannerHover(false)}
        onFocus={() => setBannerHover(true)}
        onBlur={() => setBannerHover(false)}
      >
        <div className="relative h-[560px] sm:h-[540px] lg:h-[620px]">
          {slides.map((slide, i) => {
            const active = i === bannerIndex;
            return (
              <div
                key={slide.id}
                id={`home-banner-slide-${slide.id}`}
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${slides.length}: ${slide.alt}`}
                aria-hidden={!active}
                className={`absolute inset-0 overflow-hidden bg-forum-950 transition-opacity duration-700 ease-in-out ${active ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
              >
                {loadedSlides.includes(i) ? (
                  <img
                    src={slide.bgImage}
                    alt={slide.alt}
                    width={1920}
                    height={1080}
                    sizes="100vw"
                    style={{ objectPosition: slide.focusPosition }}
                    className="absolute inset-0 h-full w-full select-none object-cover"
                    decoding="async"
                    loading={i === 0 ? 'eager' : 'lazy'}
                    fetchPriority={i === bannerIndex ? 'high' : 'low'}
                  />
                ) : null}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(1,18,44,0.78)_0%,rgba(1,18,44,0.52)_30%,rgba(1,18,44,0.08)_55%,rgba(1,18,44,0)_72%)]"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-forum-950/55 via-forum-950/15 to-transparent"
                />
                <div className="relative z-10 mx-auto grid h-full w-full max-w-7xl items-center px-4 pb-28 pt-24 sm:px-6 sm:pb-12 sm:pt-20 lg:grid-cols-[minmax(0,1.35fr)_minmax(360px,0.65fr)] lg:gap-8 lg:px-8 lg:pb-16 lg:pt-20">
                  {/* <div className="relative max-w-xl pr-[104px] sm:pr-0">
                    <div className="absolute -inset-x-4 -inset-y-5 -z-10 rounded-2xl bg-forum-950/25 backdrop-blur-[2px]" aria-hidden />
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-forum-950/40 px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-brass-100 ring-1 ring-inset ring-white/20 backdrop-blur sm:text-[11px]">
                      <Icon className="h-3.5 w-3.5" />
                      {slide.eyebrow.label}
                    </span>
                    <h1 className="mt-5 text-xl font-semibold leading-[1.2] text-white drop-shadow-sm sm:mt-6 sm:max-w-4xl sm:text-2xl lg:text-3xl">
                      {slide.title.split(slide.highlightWord).length === 2 ? (
                        <>
                          {slide.title.split(slide.highlightWord)[0]}
                          <span className="text-brass-100">{slide.highlightWord}</span>
                          {slide.title.split(slide.highlightWord)[1]}
                        </>
                      ) : (
                        <>
                          {slide.title}
                        </>
                      )}
                    </h1>
                    <p className="mt-4 max-w-2xl text-xs leading-relaxed text-white/90 sm:mt-5 sm:text-sm lg:text-base">
                      {slide.lead}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5 sm:mt-4">
                      {slide.chips.map((chip) => (
                        <span
                          key={chip.label}
                          className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-forum-950/35 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur sm:text-[11px]"
                        >
                          <span className="text-white/80">{chip.label}</span>
                          {chip.value ? (
                            <span className="font-semibold text-brass-100">{chip.value}</span>
                          ) : null}
                        </span>
                      ))}
                    </div>
                    <div className="mt-5 grid grid-cols-1 items-center gap-2 sm:mt-6 sm:flex sm:flex-wrap sm:gap-2.5">
                      {slide.ctas.map((cta, idx) => {
                        const CtaIcon = cta.icon;
                        if (cta.variant === 'primary') {
                          return (
                            <Button
                              key={cta.to + idx}
                              as="link"
                              to={cta.to}
                              size="sm"
                              variant="primary"
                              className="min-h-9 w-full whitespace-nowrap bg-brass-500 px-4 text-xs text-forum-950 hover:bg-brass-700 focus-visible:ring-brass-500 sm:min-h-10 sm:w-auto sm:px-5 sm:text-sm"
                            >
                              {cta.label}
                              {CtaIcon ? <CtaIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : null}
                            </Button>
                          );
                        }
                        return (
                          <Button
                            key={cta.to + idx}
                            as="link"
                            to={cta.to}
                            size="sm"
                            variant="outline"
                            className="min-h-9 w-full whitespace-nowrap border-white/40 bg-forum-950/30 px-4 text-xs text-white hover:bg-forum-950/50 focus-visible:ring-white/60 backdrop-blur sm:min-h-10 sm:w-auto sm:px-5 sm:text-sm"
                          >
                            {CtaIcon ? <CtaIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : null}
                            {cta.label}
                          </Button>
                        );
                      })}
                    </div>
                  </div> */}
                  <div className="relative max-w-2xl pr-10 sm:pr-0">
                    <h1 className="font-display text-[34px] font-semibold leading-[1.08] text-white drop-shadow-[0_3px_22px_rgba(1,14,36,0.9)] sm:text-5xl lg:text-[54px]">
                      International Forum of Scientists and Mental Health Professionals
                    </h1>
                  </div>
                  <BannerGlobe chips={slide.chips} active={active} />
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={goPrev}
          aria-label="Previous slide"
          className="absolute bottom-20 left-4 z-20 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-forum-950/40 text-white backdrop-blur transition hover:bg-forum-950/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-brass-300 sm:left-4 sm:top-1/2 sm:-translate-y-1/2 sm:h-11 sm:w-11"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={goNext}
          aria-label="Next slide"
          className="absolute bottom-20 right-4 z-20 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-forum-950/40 text-white backdrop-blur transition hover:bg-forum-950/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-brass-300 sm:right-4 sm:top-1/2 sm:-translate-y-1/2 sm:h-11 sm:w-11"
        >
          <ChevronRight className="h-5 w-5" />
        </button>

        <div className="absolute bottom-4 left-0 right-0 z-20 flex items-center justify-center gap-3 px-4 sm:bottom-6 sm:justify-between sm:px-8 lg:px-12">
          <span className="hidden sm:block" aria-hidden="true" />
          <ol role="tablist" aria-label="Home banner slides" className="flex items-center gap-2">
            {slides.map((slide, i) => (
              <li key={slide.id}>
                <button
                  role="tab"
                  aria-selected={i === bannerIndex}
                  aria-controls={`home-banner-slide-${slide.id}`}
                  aria-label={`Go to slide ${i + 1}`}
                  onClick={() => setBannerIndex(i)}
                  className={`h-2 rounded-full transition-all duration-500 ${
                    i === bannerIndex ? 'w-10 bg-brass-100' : 'w-2 bg-white/45 hover:bg-white/70'
                  }`}
                />
              </li>
            ))}
          </ol>
          <span className="hidden rounded-full border border-white/15 bg-forum-950/35 px-3 py-1 text-[11px] font-semibold text-white/90 backdrop-blur sm:inline-flex">
            {bannerIndex + 1} / {slides.length}
          </span>
        </div>
      </section>

      <Section bg="paper">
        <HomeStatistics />
      </Section>

      <Section bg="forum">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(340px,0.72fr)] lg:gap-16">
          <div className="max-w-2xl">
            <span className="text-sm font-semibold uppercase tracking-wider text-slateteal-700">
              Our Global Community
            </span>
            <h2 className="mt-3 font-display text-3xl font-semibold text-forum-900 sm:text-4xl">
              A network united by scientific excellence
            </h2>
            <p className="mt-5 text-lg text-ink-muted">
              Operating across multiple continents, we bring together research scholars,
              scientists, and mental health professionals who share a commitment to
              rigorous, ethical, and impactful work.
            </p>
          </div>

          <div className="global-community-stack" aria-label="Our professional community">
            <CommunityRoleCard icon={GraduationCap} label="Research Scholars" index={1} />
            <CommunityRoleCard icon={BookOpen} label="Scientists" index={2} />
            <CommunityRoleCard icon={HeartHandshake} label="Mental Health Professionals" index={3} />
          </div>
        </div>
      </Section>

      <Section bg="paper">
        <div className="text-center max-w-2xl mx-auto">
          <span className="text-sm font-semibold uppercase tracking-wider text-slateteal-700">
            What We Offer
          </span>
          <h2 className="mt-3 font-display text-3xl font-semibold text-forum-900 sm:text-4xl">
            For Members
          </h2>
          <p className="mt-5 text-lg text-ink-muted">
            Comprehensive support systems designed to empower researchers and
            practitioners at every stage of their journey.
          </p>
        </div>
        <MemberBenefitsNetwork benefits={memberBenefits} />
      </Section>

      <Section bg="raised">
        <div className="text-center max-w-2xl mx-auto">
          <span className="text-sm font-semibold uppercase tracking-wider text-brass-700">
            For the Public
          </span>
          <h2 className="mt-3 font-display text-3xl font-semibold text-forum-900 sm:text-4xl">
            Access trusted, evidence-based knowledge
          </h2>
          <p className="mt-5 text-lg text-ink-muted">
            Our public resources help you make informed decisions with insights
            grounded in scientific rigour.
          </p>
        </div>
        <div className="mt-14 grid gap-6 sm:grid-cols-3">
          {publicBenefits.map((b) => {
            const Icon = b.icon;
            return (
              <div
                key={b.title}
                className="group rounded-xl border border-paper-border bg-paper p-6 transition-all hover:border-brass-500/30 hover:bg-brass-100/30"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brass-100 text-brass-700 group-hover:bg-brass-500 group-hover:text-white transition-colors">
                  <Icon className="h-6 w-6" />
                </div>
                <h3 className="mt-5 text-lg font-semibold text-forum-900">{b.title}</h3>
                <p className="mt-2 leading-relaxed text-ink-muted">{b.desc}</p>
              </div>
            );
          })}
        </div>
        <div className="mt-10 flex justify-center">
          <Button as="link" to="/research" size="lg">
            View Published Research Papers
          </Button>
        </div>
      </Section>

      <Section bg="slateteal">
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
          <div className="rounded-2xl bg-paper-raised p-8 sm:p-10 shadow-sm">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-forum-600 text-white">
              <Target className="h-6 w-6" />
            </div>
            <h3 className="mt-6 font-display text-2xl font-semibold text-forum-900">
              Our Vision
            </h3>
            <p className="mt-4 leading-relaxed text-ink-muted">
              More than{' '}
              <strong className="text-forum-700">1,000 research brains</strong> are
              now united in IFSMHP. Scientists and mental health professionals
              contribute scientific views and opinions through research papers,
              symposia, and collaborative initiatives on products and services at
              the international level.
            </p>
          </div>

          <div className="rounded-2xl bg-forum-900 p-8 sm:p-10 shadow-sm">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brass-500 text-white">
              <Rocket className="h-6 w-6" />
            </div>
            <h3 className="mt-6 font-display text-2xl font-semibold text-white">
              Our Mission
            </h3>
            <p className="mt-4 leading-relaxed text-forum-100/80">
              To enlighten people worldwide with scientific views and evidence-based
              opinions about products, services, and experiences that impact{' '}
              <strong className="text-brass-100">mental health</strong> and{' '}
              <strong className="text-brass-100">scientific advancement</strong>.
            </p>
          </div>
        </div>
      </Section>

      <Section bg="paper">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-forum-600 to-forum-900 p-10 sm:p-14">
          <div
            className="absolute inset-0 opacity-5"
            style={{ backgroundImage: TRIANGLE_SVG }}
          />
          <div className="relative grid gap-8 items-center lg:grid-cols-5">
            <div className="lg:col-span-3">
              <h2 className="font-display text-3xl font-semibold text-white sm:text-4xl">
                Ready to contribute to global scientific excellence?
              </h2>
              <p className="mt-4 text-lg text-forum-100/80">
                Join our growing community of researchers and mental health
                professionals. Your voice matters.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 lg:col-span-2 lg:justify-end">
              <Button as="link" to="/register" size="lg" className="bg-brass-500 hover:bg-brass-700 focus-visible:ring-brass-500">
                Register Today
                <ArrowRight className="h-4.5 w-4.5" />
              </Button>
              <Button
                as="link"
                to="/membership"
                size="lg"
                variant="outline"
                className="border-white/30 text-white hover:bg-white/10 focus-visible:ring-white/50 bg-transparent"
              >
                Learn More
              </Button>
            </div>
          </div>
        </div>
      </Section>

      <GallerySection sectionId="gallery-section" />
    </>
  );
}

function MemberBenefitsNetwork({ benefits }: { benefits: typeof memberBenefits }) {
  return (
    <div className="member-benefits-network mt-12 lg:mt-14">
      <svg
        aria-hidden="true"
        viewBox="0 0 1100 570"
        preserveAspectRatio="none"
        className="member-benefits-connectors"
      >
        <path d="M550 285 C550 218 550 155 550 75" />
        <path d="M550 285 C690 270 815 230 975 215" />
        <path d="M550 285 C665 345 750 428 875 505" />
        <path d="M550 285 C435 345 350 428 225 505" />
        <path d="M550 285 C410 270 285 230 125 215" />
      </svg>

      <div className="member-benefits-hub" aria-hidden="true">
        <span className="member-benefits-hub-ring" />
        <Users className="h-7 w-7" />
        <span>Member support</span>
      </div>

      {benefits.map(({ icon: Icon, title, desc }, index) => (
        <article
          key={title}
          className={`member-benefit-node member-benefit-node-${index + 1}`}
        >
          <div className="member-benefit-icon">
            <span className="member-benefit-icon-ring" aria-hidden="true" />
            <Icon className="relative z-10 h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-forum-900">{title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">{desc}</p>
          </div>
        </article>
      ))}
    </div>
  );
}

type HomeStatsState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; cards: ReturnType<typeof homeStatCards> };

function HomeStatistics() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<HomeStatsState>({ kind: 'loading' });

  useEffect(() => {
    const element = sectionRef.current;
    if (!element) return;
    if (!('IntersectionObserver' in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.22 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let active = new AbortController();

    const load = (background: boolean) => {
      active.abort();
      active = new AbortController();
      const signal = active.signal;
      if (!background) setState({ kind: 'loading' });
      publicApi.stats(signal)
        .then((stats) => {
          if (cancelled || signal.aborted) return;
          if (!stats.composition || !Array.isArray(stats.composition.groups) || typeof stats.composition.total !== 'number') {
            if (!background) setState({ kind: 'error' });
            return;
          }
          setState({ kind: 'ready', cards: homeStatCards(stats.composition) });
        })
        .catch(() => {
          if (!cancelled && !signal.aborted && !background) setState({ kind: 'error' });
        });
    };

    const refresh = () => {
      if (document.visibilityState === 'hidden') return;
      load(true);
    };

    load(false);
    const timer = window.setInterval(refresh, HOME_STATS_REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      cancelled = true;
      active.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [attempt]);

  return (
    <div ref={sectionRef} className={`home-stats ${visible ? 'is-visible' : ''}`} aria-busy={state.kind === 'loading'}>
      <HomeStatisticsBody state={state} visible={visible} onRetry={() => setAttempt((value) => value + 1)} />
    </div>
  );
}

function HomeStatisticsBody({ state, visible, onRetry }: { state: HomeStatsState; visible: boolean; onRetry: () => void }) {
  switch (state.kind) {
    case 'loading':
      return <p className="text-center text-sm text-forum-800" role="status">Loading member totals…</p>;
    case 'error':
      return (
        <div className="text-center" role="alert">
          <p className="text-sm text-forum-800">Member totals could not be loaded.</p>
          <button
            type="button"
            className="mt-3 rounded-full border border-brass-400 bg-white px-4 py-2 text-sm font-semibold text-forum-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brass-400"
            onClick={onRetry}
          >
            Try again
          </button>
        </div>
      );
    case 'ready':
      return (
        <>
          <div className="home-stats-connector" aria-hidden="true" />
          <div className="home-stats-grid">
            {state.cards.map((stat, index) => {
              const Icon = stat.icon;
              const targetCard = index === state.cards.length - 1;
              return (
                <article
                  key={stat.label}
                  className={`home-stats-card ${targetCard ? 'home-stats-card-target' : ''}`}
                  style={{ '--stat-index': index } as CSSProperties}
                >
                  <div className={`home-stats-icon ${targetCard ? 'home-stats-icon-target' : ''}`}>
                    <Icon className="relative z-10 h-7 w-7" />
                  </div>
                  <AnimatedStatValue value={stat.value} active={visible} delay={index * 140} />
                  <p className="home-stats-label">{stat.label}</p>
                </article>
              );
            })}
          </div>
        </>
      );
    default: {
      const unexpected: never = state;
      return unexpected;
    }
  }
}

function AnimatedStatValue({ value, active, delay }: { value: string; active: boolean; delay: number }) {
  const target = statTarget(value);
  const [display, setDisplay] = useState(() => formatStatValue(0, value));

  useEffect(() => {
    if (!active) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setDisplay(value);
      return;
    }

    let frame = 0;
    let startedAt = 0;
    const timeout = window.setTimeout(() => {
      const tick = (time: number) => {
        if (!startedAt) startedAt = time;
        const progress = Math.min((time - startedAt) / 1250, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplay(formatStatValue(Math.round(target * eased), value));
        if (progress < 1) frame = window.requestAnimationFrame(tick);
      };
      frame = window.requestAnimationFrame(tick);
    }, delay);

    return () => {
      window.clearTimeout(timeout);
      window.cancelAnimationFrame(frame);
    };
  }, [active, delay, target, value]);

  return (
    <p className="home-stats-value" aria-label={value}>
      <span aria-hidden="true">{display}</span>
    </p>
  );
}

function CommunityRoleCard({
  icon: Icon,
  label,
  index,
}: {
  icon: typeof GraduationCap;
  label: string;
  index: number;
}) {
  return (
    <div className={`global-community-card global-community-card-${index}`}>
      <span className="global-community-card-icon">
        <Icon className="h-5 w-5" />
      </span>
      <span className="font-display text-sm font-semibold text-forum-900 sm:text-base">
        {label}
      </span>
    </div>
  );
}

function BannerGlobe({
  chips,
  active,
}: {
  chips: HomeBannerSlide['chips'];
  active: boolean;
}) {
  const svgId = useId().replace(/:/g, '');
  const clipId = `home-globe-clip-${svgId}`;
  const fillId = `home-globe-fill-${svgId}`;

  return (
    <div
      aria-hidden="true"
      className={`home-globe-visual hidden lg:block ${active ? 'is-active' : ''}`}
    >
      <div className="home-globe-orbit home-globe-orbit-one" />
      <div className="home-globe-orbit home-globe-orbit-two" />
      <div className="home-globe-sphere">
        <div className="home-globe-shine" />
        <svg viewBox="0 0 300 300" className="h-full w-full" focusable="false">
          <defs>
            <clipPath id={clipId}>
              <circle cx="150" cy="150" r="141" />
            </clipPath>
            <radialGradient id={fillId} cx="35%" cy="25%" r="80%">
              <stop offset="0%" stopColor="#80d6e4" stopOpacity="0.34" />
              <stop offset="52%" stopColor="#07516d" stopOpacity="0.5" />
              <stop offset="100%" stopColor="#012559" stopOpacity="0.88" />
            </radialGradient>
          </defs>
          <circle cx="150" cy="150" r="141" fill={`url(#${fillId})`} stroke="rgba(255,255,255,.56)" strokeWidth="1.5" />
          <g clipPath={`url(#${clipId})`} className="home-globe-grid">
            <ellipse cx="150" cy="150" rx="62" ry="141" />
            <ellipse cx="150" cy="150" rx="112" ry="141" />
            <ellipse cx="150" cy="150" rx="141" ry="45" />
            <ellipse cx="150" cy="150" rx="141" ry="94" />
            <path d="M-10 96 C45 55 78 68 112 95 S178 138 218 107 276 49 326 82" />
            <path d="M-16 214 C37 185 77 206 116 229 S183 254 218 222 275 174 320 201" />
          </g>
          <g className="home-globe-land" clipPath={`url(#${clipId})`}>
            <path d="M72 74c20-22 48-31 72-24l14 17-15 19-21 3-12 22-24-4-18-17 4-16Z" />
            <path d="m117 124 29-17 35 8 17 24-12 17-22-7-16 22-21-12-18-19 8-16Z" />
            <path d="m184 63 31 8 23 25-12 22-25 4-10 22-17-12 8-26-14-18 16-25Z" />
            <path d="m196 176 30-11 27 19-8 29-29 22-18-20-17-18 15-21Z" />
          </g>
          <g className="home-globe-points">
            <circle cx="93" cy="104" r="4" />
            <circle cx="199" cy="118" r="4" />
            <circle cx="183" cy="211" r="4" />
          </g>
        </svg>
      </div>

      <svg viewBox="0 0 520 430" className="home-globe-connectors" focusable="false">
        <path d="M116 78 C164 78 166 122 205 145" />
        <path d="M414 174 C376 174 360 186 329 198" />
        <path d="M134 357 C176 333 183 298 216 277" />
      </svg>

      {chips.slice(0, 3).map((chip, index) => (
        <div key={`${chip.label}-${index}`} className={`home-globe-label home-globe-label-${index + 1}`}>
          <span className="home-globe-label-dot" />
          <span>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-white/65">
              {chip.label}
            </span>
            {chip.value && (
              <span className="mt-0.5 block text-xs font-semibold text-brass-100">
                {chip.value}
              </span>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}
