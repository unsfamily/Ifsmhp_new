import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Atom,
  Building2,
  CalendarDays,
  Castle,
  FlaskConical,
  GraduationCap,
  HeartPulse,
  Landmark,
  MapPin,
  Megaphone,
  Mountain,
  Sparkles,
  Trees,
  UserRound,
  Users,
  Wallet,
  Waves,
} from 'lucide-react';
import logoImg from '../../assets/images/logo.webp';
import {
  MAHARASHTRA_CHAPTER_MOTTO,
  MAHARASHTRA_CHAPTER_TERM,
  maharashtraAppointmentTotals,
  maharashtraDistrictLayer,
  maharashtraDivisions,
  maharashtraExecutives,
  maharashtraInstitutionalLayer,
  maharashtraLeadership,
  type OrgTreeRole,
} from '../../domain/maharashtraChapter';

const executiveIcons: Record<string, LucideIcon> = {
  'joint-secretary': Users,
  'research-secretary': FlaskConical,
  'membership-secretary': UserRound,
  'programme-secretary': CalendarDays,
  'academic-coordinator': GraduationCap,
  'mental-health-coordinator': HeartPulse,
  'scientific-coordinator': Atom,
  'communications-secretary': Megaphone,
  'finance-coordinator': Wallet,
  'women-youth-coordinator': Sparkles,
};

const divisionIcons: Record<string, LucideIcon> = {
  'div-konkan': Waves,
  'div-pune': Landmark,
  'div-nashik': Mountain,
  'div-sambhajinagar': Castle,
  'div-amravati': Trees,
  'div-nagpur': MapPin,
};

function LevelLabel({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="flex h-[5.75rem] w-[8.75rem] shrink-0 items-center justify-center rounded-full bg-[#0c2348] px-3 text-center shadow-sm ring-1 ring-[#e6c36a]/60">
      <p className="text-[11px] font-semibold uppercase leading-tight tracking-[0.04em] text-[#f6e3ad]">
        {title}
        <span className="mt-1 block text-[11px] font-medium normal-case tracking-normal text-[#f6e3ad]/85">{detail}</span>
      </p>
    </div>
  );
}

function LeadershipPill({ role, tone }: { role: OrgTreeRole; tone: 'navy' | 'admiral' | 'gold' }) {
  const toneClass =
    tone === 'gold'
      ? 'bg-gradient-to-b from-[#f8e7b0] to-[#d7a84a] text-[#1c2d4a] ring-[#8a6230]/30'
      : tone === 'admiral'
        ? 'bg-gradient-to-b from-[#1a3d78] to-[#102a56] text-[#f6e3ad] ring-[#e6c36a]/40'
        : 'bg-gradient-to-b from-[#16325f] to-[#0b1c38] text-[#f6e3ad] ring-[#e6c36a]/40';

  return (
    <li className={`relative z-10 w-full max-w-xl rounded-full px-5 py-3 text-center shadow-lg ring-1 ${toneClass}`}>
      <p className="text-[15px] font-semibold leading-snug sm:text-[16px]">{role.title}</p>
      {role.detail && <p className="mt-0.5 text-[12px] font-medium opacity-85">{role.detail}</p>}
      {role.name && <p className="mt-1 text-[13px] font-semibold">{role.name}</p>}
    </li>
  );
}

function LeafCard({
  role,
  icon: Icon,
  tone,
}: {
  role: OrgTreeRole;
  icon?: LucideIcon;
  tone: 'cream' | 'sky';
}) {
  const toneClass =
    tone === 'sky'
      ? 'border-[#9ec8e4] bg-gradient-to-b from-[#f4fbff] to-[#d9eef8] text-[#0c2348]'
      : 'border-[#e4c98a] bg-gradient-to-b from-[#fff9ea] to-[#f3dd9a] text-[#1c2d4a]';

  return (
    <div className={`flex h-full min-h-[104px] w-full flex-col items-center justify-center rounded-2xl border px-2.5 py-3 text-center shadow-[0_8px_16px_rgba(28,45,74,0.08)] ${toneClass}`}>
      {Icon && <Icon className="mb-1.5 h-5 w-5 shrink-0 opacity-80" aria-hidden="true" />}
      <p className="text-[12px] font-semibold leading-snug sm:text-[13px]">{role.title}</p>
      {role.seats && role.seats > 1 && <p className="mt-1 text-[11px] font-medium opacity-75">({role.seats})</p>}
    </div>
  );
}

function WideBar({ role, icon: Icon }: { role: OrgTreeRole; icon: LucideIcon }) {
  return (
    <div className="flex w-full items-center justify-center gap-3 rounded-full border border-[#e4c98a] bg-gradient-to-r from-[#f8e7b0] via-[#e8c56b] to-[#f8e7b0] px-5 py-3 text-center text-[#1c2d4a] shadow-md">
      <Icon className="hidden h-5 w-5 shrink-0 sm:block" aria-hidden="true" />
      <p>
        <span className="block text-[14px] font-semibold sm:text-[15px]">{role.title}</span>
        {role.detail && <span className="mt-0.5 block text-[12px] font-medium opacity-80">{role.detail}</span>}
      </p>
    </div>
  );
}

const connector = 'bg-[#8a6230]';

function railEndClass(columns: 5 | 6): string {
  switch (columns) {
    case 5:
      return 'lg:right-[calc((100%-3rem)/10)]';
    case 6:
      return 'lg:right-[calc((100%-3.75rem)/12)]';
    default: {
      const unreachable: never = columns;
      return unreachable;
    }
  }
}

function RoleGrid({
  roles,
  icons,
  tone,
  columns,
  desktopColumns,
}: {
  roles: OrgTreeRole[];
  icons: Record<string, LucideIcon>;
  tone: 'cream' | 'sky';
  columns: string;
  desktopColumns: 5 | 6;
}) {
  return (
    <div className="relative min-w-0">
      <span aria-hidden="true" className={`absolute left-0 right-0 top-0 h-px lg:-left-[17px] ${railEndClass(desktopColumns)} ${connector}`} />
      <ul className={`grid items-stretch gap-x-3 pt-3 ${columns}`}>
        {roles.map((role) => (
          <li key={role.id} className="relative min-w-0">
            <span aria-hidden="true" className={`absolute left-1/2 top-0 h-[13px] w-px -translate-x-1/2 -translate-y-full ${connector}`} />
            <LeafCard role={role} icon={icons[role.id]} tone={tone} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function rowsOf(roles: OrgTreeRole[], size: number): OrgTreeRole[][] {
  const rows: OrgTreeRole[][] = [];
  for (let index = 0; index < roles.length; index += size) rows.push(roles.slice(index, index + size));
  return rows;
}

function compactRail(seats: 1 | 2): string {
  switch (seats) {
    case 1:
      return 'right-1/2';
    case 2:
      return 'right-[calc((100%-0.75rem)/4)]';
    default: {
      const unreachable: never = seats;
      return unreachable;
    }
  }
}

function CompactRows({
  roles,
  icons,
  tone,
  perRow,
}: {
  roles: OrgTreeRole[];
  icons: Record<string, LucideIcon>;
  tone: 'cream' | 'sky';
  perRow: 1 | 2;
}) {
  return (
    <div className="space-y-3">
      {rowsOf(roles, perRow).map((row) => {
        const seats: 1 | 2 = row.length === 1 ? 1 : 2;
        return (
          <div key={row[0]?.id} className="relative">
            <span aria-hidden="true" className={`absolute -left-4 top-0 h-px ${compactRail(seats)} ${connector}`} />
            <ul className={`grid gap-x-3 pt-3 ${seats === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
              {row.map((role) => (
                <li key={role.id} className="relative min-w-0">
                  <span aria-hidden="true" className={`absolute left-1/2 top-0 h-[13px] w-px -translate-x-1/2 -translate-y-full ${connector}`} />
                  <LeafCard role={role} icon={icons[role.id]} tone={tone} />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function CompactLevel({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <div className="relative w-fit">
        <span aria-hidden="true" className={`absolute -left-4 top-1/2 h-px w-[17px] -translate-y-1/2 ${connector}`} />
        <LevelLabel title={title} detail={detail} />
      </div>
      {children}
    </div>
  );
}

function CompactWide({ role, icon }: { role: OrgTreeRole; icon: LucideIcon }) {
  return (
    <div className="relative">
      <span aria-hidden="true" className={`absolute -left-4 top-1/2 h-px w-[17px] -translate-y-1/2 ${connector}`} />
      <WideBar role={role} icon={icon} />
    </div>
  );
}

function WideBranch({ role, icon }: { role: OrgTreeRole; icon: LucideIcon }) {
  return (
    <div className="relative w-full">
      <span aria-hidden="true" className={`absolute right-full top-1/2 hidden h-px w-[17px] -translate-y-1/2 ${connector} lg:block`} />
      <WideBar role={role} icon={icon} />
    </div>
  );
}

function LevelBand({
  title,
  detail,
  children,
  labelClassName = '',
  contentClassName = '',
}: {
  title: string;
  detail: string;
  children: ReactNode;
  labelClassName?: string;
  contentClassName?: string;
}) {
  return (
    <>
      <div className={`relative z-10 flex items-center lg:justify-end lg:pr-4 ${labelClassName}`}>
        <LevelLabel title={title} detail={detail} />
      </div>
      <div className={`relative min-w-0 ${contentClassName}`}>
        <div className="w-full">{children}</div>
      </div>
    </>
  );
}

const leadershipTones = ['navy', 'admiral', 'gold'] as const;

export default function MaharashtraOrgTree() {
  const [cro, advisor, secretary] = maharashtraLeadership;

  return (
    <section aria-labelledby="maharashtra-org-tree-heading" className="border-t border-paper-border bg-paper-raised">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-12">
        <div className="relative overflow-hidden rounded-[28px] border border-[#d4b36a] bg-gradient-to-b from-[#e7f6ff] via-[#f8fbff] to-[#eef6e6] shadow-[0_18px_40px_rgba(12,35,72,0.12)]">
          <header className="relative px-4 pb-2 pt-6 sm:px-8 sm:pt-8">
            <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
              <img src={logoImg} alt="" className="h-16 w-16 shrink-0 rounded-2xl bg-white/80 object-contain p-1 shadow-sm ring-1 ring-[#d4b36a]/60" />
              <div className="min-w-0">
                <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#0c2348] sm:text-[13px]">
                  International Forum for Scientists and Mental Health Professionals (IFSMHP)
                </p>
                <p className="mt-1 text-[13px] font-medium text-[#1d4e89]">{MAHARASHTRA_CHAPTER_MOTTO}</p>
              </div>
            </div>
            <h2 id="maharashtra-org-tree-heading" className="mx-auto mt-5 max-w-4xl rounded-full bg-gradient-to-r from-[#8a6230] via-[#f0d078] to-[#8a6230] px-4 py-2.5 text-center text-[15px] font-semibold text-[#1c2d4a] shadow-md sm:text-[18px]">
              Maharashtra State Chapter – Organisational Tree ({MAHARASHTRA_CHAPTER_TERM})
            </h2>
          </header>

          <div className="relative px-4 py-8 sm:px-6 lg:px-8">
            <ol className="relative z-10 mx-auto flex max-w-xl flex-col items-center gap-4 before:absolute before:bottom-6 before:left-1/2 before:top-6 before:w-px before:-translate-x-1/2 before:bg-[#8a6230]">
              {cro && <LeadershipPill role={cro} tone={leadershipTones[0]} />}
              {advisor && <LeadershipPill role={advisor} tone={leadershipTones[1]} />}
              {secretary && <LeadershipPill role={secretary} tone={leadershipTones[2]} />}
            </ol>

            <div aria-hidden="true" className={`mx-auto h-6 w-px ${connector}`} />

            <div className="relative lg:hidden">
              <span aria-hidden="true" className={`absolute left-0 right-1/2 top-0 h-px ${connector}`} />
              <div className="space-y-5 border-l border-[#8a6230] pl-4">
                <CompactLevel title="State Executive Committee" detail={`${maharashtraAppointmentTotals.stateExecutives} positions`}>
                  <div className="sm:hidden">
                    <CompactRows roles={maharashtraExecutives} icons={executiveIcons} tone="cream" perRow={1} />
                  </div>
                  <div className="hidden sm:block">
                    <CompactRows roles={maharashtraExecutives} icons={executiveIcons} tone="cream" perRow={2} />
                  </div>
                </CompactLevel>
                <CompactLevel title="Divisional Level" detail={`${maharashtraAppointmentTotals.divisionalCoordinators}`}>
                  <div className="sm:hidden">
                    <CompactRows roles={maharashtraDivisions} icons={divisionIcons} tone="sky" perRow={1} />
                  </div>
                  <div className="hidden sm:block">
                    <CompactRows roles={maharashtraDivisions} icons={divisionIcons} tone="sky" perRow={2} />
                  </div>
                </CompactLevel>
                <CompactLevel title="District Level" detail={`${maharashtraAppointmentTotals.districtCoordinators}`}>
                  <CompactWide role={maharashtraDistrictLayer} icon={MapPin} />
                </CompactLevel>
                <CompactLevel title="Institutional Level" detail="Members and volunteers">
                  <CompactWide role={maharashtraInstitutionalLayer} icon={Building2} />
                </CompactLevel>
              </div>
            </div>

            <div className="relative hidden items-start gap-y-8 lg:grid lg:grid-cols-[11.75rem_minmax(0,1fr)] lg:items-center lg:gap-x-8 lg:gap-y-6">
              <span aria-hidden="true" className={`absolute bottom-[4.625rem] left-[12.75rem] top-0 z-0 hidden w-px ${connector} lg:block`} />

              <LevelBand title="State Executive Committee" detail={`${maharashtraAppointmentTotals.stateExecutives} positions`} labelClassName="lg:self-end lg:pb-6">
                <div className="space-y-4">
                  <RoleGrid roles={maharashtraExecutives.slice(0, 5)} icons={executiveIcons} tone="cream" columns="lg:grid-cols-5" desktopColumns={5} />
                  <RoleGrid roles={maharashtraExecutives.slice(5)} icons={executiveIcons} tone="cream" columns="lg:grid-cols-5" desktopColumns={5} />
                </div>
              </LevelBand>

              <LevelBand title="Divisional Level" detail={`${maharashtraAppointmentTotals.divisionalCoordinators}`} contentClassName="lg:flex lg:min-h-[9.25rem] lg:items-center">
                <RoleGrid roles={maharashtraDivisions} icons={divisionIcons} tone="sky" columns="lg:grid-cols-6" desktopColumns={6} />
              </LevelBand>

              <LevelBand title="District Level" detail={`${maharashtraAppointmentTotals.districtCoordinators}`} contentClassName="lg:flex lg:min-h-[9.25rem] lg:items-center">
                <WideBranch role={maharashtraDistrictLayer} icon={MapPin} />
              </LevelBand>

              <LevelBand title="Institutional Level" detail="Members and volunteers" contentClassName="lg:flex lg:min-h-[9.25rem] lg:items-center">
                <WideBranch role={maharashtraInstitutionalLayer} icon={Building2} />
              </LevelBand>
            </div>
          </div>

          <footer className="relative flex flex-col gap-3 bg-[#0c2348] px-4 py-4 text-[#f6e3ad] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em]">Total proposed appointments</p>
            <p className="text-[13px] font-medium">State executives: <span className="font-display text-lg font-semibold tabular-nums">{maharashtraAppointmentTotals.stateExecutives}</span></p>
            <p className="text-[13px] font-medium">Divisional coordinators: <span className="font-display text-lg font-semibold tabular-nums">{maharashtraAppointmentTotals.divisionalCoordinators}</span></p>
            <p className="text-[13px] font-medium">District coordinators: <span className="font-display text-lg font-semibold tabular-nums">{maharashtraAppointmentTotals.districtCoordinators}</span></p>
            <p className="rounded-full bg-gradient-to-r from-[#f8e7b0] to-[#d7a84a] px-4 py-2 text-[14px] font-semibold text-[#1c2d4a]">
              Total: {maharashtraAppointmentTotals.total}
            </p>
          </footer>
        </div>
      </div>
    </section>
  );
}
