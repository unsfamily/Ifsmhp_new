export type CeremonyAward = {
  name: string;
  discipline: string;
};

export type CeremonyAwardGroup = {
  label: string;
  title: string;
  awards: CeremonyAward[];
};

export type CeremonyDivision = {
  title: string;
  detail?: string;
  description?: string;
  eligibility?: string;
  level?: string;
};

export type AwardEligibilityRule = {
  title: string;
  detail: string;
};

export type AwardContributionRule = {
  field: string;
  detail: string;
};

export type AwardEvaluationRow = {
  parameter: string;
  marks: number;
};

export type AwardAllocationRow = {
  division: string;
  categories: number;
  senior: number;
  midCareer: number;
  young: number;
  total: number;
};

export type CeremonyMedal = {
  name: string;
};

export type CeremonyCommitteeMember = {
  name: string;
  role: string;
  organisation: string;
  affiliation?: string;
  tagline?: string;
  photoKey?: 'yaseen-shaikh' | 'hemachandran-ravikumar';
  summary?: string[];
  highlights?: { label: string; value: string }[];
  milestones?: { title: string; detail: string }[];
  identifiers?: { label: string; href?: string }[];
};

export type CeremonyProgramme = {
  kicker?: string;
  title?: string;
  date?: string;
  groups: CeremonyAwardGroup[];
  medals?: CeremonyMedal[];
  divisions: CeremonyDivision[];
  allocation?: AwardAllocationRow[];
  allocationNote?: string;
  divisionNote?: string;
  totalLabel?: string;
  reference?: string;
  notice?: string;
  eligibilityIntro?: string;
  eligibilityRules?: AwardEligibilityRule[];
  contributionRules?: AwardContributionRule[];
  nominationDocuments?: string[];
  evaluation?: AwardEvaluationRow[];
  qualifyingScores?: string;
  selectionNote?: string;
  committee?: CeremonyCommitteeMember[];
};

export const CEREMONY_EVENT_DATE = '26 December 2026';
/** Ceremony start, Asia/Kolkata. Registration opens earlier; see ceremonyDaySchedule. */
export const CEREMONY_START_ISO = '2026-12-26T09:00:00+05:30';
/** Official programme concludes at 15:00 IST. */
export const CEREMONY_END_ISO = '2026-12-26T15:00:00+05:30';
export const CEREMONY_DATE_ISO = '2026-12-26';
export const CEREMONY_PAGE_TITLE = 'Second International IFSMHP Awards 2026';
export const CEREMONY_VENUE = 'A.R. Shaikh Assembly Hall (Azam Campus)';
export const CEREMONY_ADDRESS = 'Azam Campus, 2390 K.B. Hidayatullah Road, New Modikhana, Camp, Pune, Maharashtra 411001';
export const CEREMONY_PROGRAMME_PDF = '/ifsmhp-awards-2026-programme.pdf';

export type CeremonyScheduleItem = {
  time: string;
  title: string;
};

export type CeremonyScheduleBlock = {
  numeral: string;
  title: string;
  items: CeremonyScheduleItem[];
};

/** Official run of show for 26 December 2026. Wording follows the printed programme. */
export const ceremonyDaySchedule: CeremonyScheduleBlock[] = [
  {
    numeral: 'I',
    title: 'Inaugural ceremony',
    items: [
      { time: '08:00 – 09:00 AM', title: 'Registration and reception' },
      { time: '09:00 – 09:05 AM', title: 'Invocation and prayer' },
      { time: '09:05 – 09:25 AM', title: 'Felicitation of dignitaries and ceremonial lighting of the lamp' },
      { time: '09:25 – 09:40 AM', title: 'Welcome and inaugural address — Chief Research Officer' },
      { time: '09:40 – 09:50 AM', title: 'Chief Advisor address' },
      { time: '09:50 – 10:05 AM', title: 'Chief Guest and Guests of Honour addresses' },
    ],
  },
  {
    numeral: 'II',
    title: 'Exclusive technology launch',
    items: [
      { time: '10:05 – 10:30 AM', title: 'UNS Frequency Therapy Technology Device Launch' },
    ],
  },
  {
    numeral: 'III',
    title: 'Awards and recognition',
    items: [
      { time: '10:30 – 10:50 AM', title: 'Four Lifetime Achievement Gold Medal Awards' },
      { time: '10:50 – 11:50 AM', title: 'Senior — Distinguished Fellows Awards (Lifetime Contribution)' },
      { time: '11:50 AM – 12:00 PM', title: 'Business Profiling Platform Launch' },
      { time: '12:00 – 12:45 PM', title: 'Second Recognition Division Awards' },
      { time: '12:45 – 01:30 PM', title: 'Lunch and professional networking' },
    ],
  },
  {
    numeral: 'IV',
    title: 'Platform launch and awards',
    items: [
      { time: '01:30 – 01:40 PM', title: '1Home1Scientist Platform Launch' },
      { time: '01:40 – 02:35 PM', title: 'Third Recognition Division Awards' },
    ],
  },
  {
    numeral: 'V',
    title: 'Valedictory ceremony',
    items: [
      { time: '02:35 – 02:40 PM', title: 'Vote of thanks' },
      { time: '02:40 – 02:50 PM', title: 'Official group photography' },
      { time: '02:50 – 02:55 PM', title: 'Contingency time' },
      { time: '02:55 – 03:00 PM', title: 'National Anthem and formal conclusion' },
      { time: '03:00 PM', title: 'Programme concludes' },
    ],
  },
];

export const ceremonyProgramme: CeremonyProgramme = {
  kicker: 'Official notification',
  title: 'Proposed commemorative award names',
  date: CEREMONY_EVENT_DATE,
  reference: 'Ref. IFSMHP/AWARDS/2026/02 · 26 October 2026',
  notice: 'These titles are proposed IFSMHP honours. They do not imply endorsement by the namesakes, their families, associated institutions, or government authorities. Final adoption remains subject to the IFSMHP Awards Committee.',
  groups: [
    {
      label: '1',
      title: 'Scientific and Technological Sciences',
      awards: [
        { name: 'Dr. M. S. Swaminathan Award', discipline: 'Agricultural & Forestry Sciences' },
        { name: 'Dr. Salim Ali Award', discipline: 'Animal, Veterinary & Fishery Sciences' },
        { name: 'Prof. N. K. Bose Award', discipline: 'Anthropological & Behavioural Sciences' },
        { name: 'Acharya P. C. Ray Award', discipline: 'Chemical Sciences' },
        { name: 'Dr. D. N. Wadia Award', discipline: 'Earth System Sciences' },
        { name: 'Sir M. Visvesvaraya Award', discipline: 'Engineering Sciences' },
        { name: 'Prof. Madhav Gadgil Award', discipline: 'Environmental Sciences' },
        { name: 'Dr. Raj Reddy Award', discipline: 'Information & Communication Science & Technology' },
        { name: 'Prof. C. N. R. Rao Award', discipline: 'Materials Science' },
        { name: 'Srinivasa Ramanujan Award', discipline: 'Mathematical Sciences' },
        { name: 'Dr. Upendranath Brahmachari Award', discipline: 'Medical Sciences' },
        { name: 'Dr. Har Gobind Khorana Award', discipline: 'New Biology (including Biochemistry, Biophysics & Molecular Biology)' },
        { name: 'Sir C. V. Raman Award', discipline: 'Physical Sciences' },
        { name: 'Prof. Birbal Sahni Award', discipline: 'Plant Sciences' },
      ],
    },
    {
      label: '2',
      title: 'Economics, Literature and Architecture',
      awards: [
        { name: 'Dr. Amartya Sen Award', discipline: 'Economics' },
        { name: 'Dr. Manmohan Singh Award', discipline: 'Economic Policy & Development' },
        { name: 'Rabindranath Tagore Award', discipline: 'Literature' },
        { name: 'Subramania Bharati Award', discipline: 'Languages & Literary Scholarship' },
        { name: 'Balkrishna Doshi Award', discipline: 'Architecture & Design' },
      ],
    },
    {
      label: '3',
      title: 'Psychology, Sociology and Human Rights',
      awards: [
        { name: 'Dr. Girindrasekhar Bose Award', discipline: 'Psychology' },
        { name: 'Prof. M. N. Srinivas Award', discipline: 'Sociology & Anthropology' },
        { name: 'Dr. B. R. Ambedkar Award', discipline: 'Human Rights & Social Justice' },
      ],
    },
    {
      label: '4',
      title: 'Journalism, Education and Law',
      awards: [
        { name: 'Ganesh Shankar Vidyarthi Award', discipline: 'Journalism & Media' },
        { name: 'Dr. Sarvepalli Radhakrishnan Award', discipline: 'Education' },
        { name: 'Justice V. R. Krishna Iyer Award', discipline: 'Law & Constitutional Studies' },
      ],
    },
    {
      label: '5',
      title: 'Traditional Medicine, Integrative & Holistic Health',
      awards: [
        { name: 'Charaka Award', discipline: 'Holistic Health' },
      ],
    },
  ],
  divisions: [
    {
      level: 'Senior',
      title: 'Distinguished Fellows Awards',
      detail: '25',
      description: 'Lifetime Contribution',
      eligibility: 'Ordinarily 20 or more years of relevant work, with sustained exceptional achievement, leadership, and lasting influence on a discipline or society.',
    },
    {
      level: 'Mid-career',
      title: 'Excellence Awards',
      detail: '25',
      description: 'Established Contribution',
      eligibility: 'Ordinarily 8–19 years of relevant work, with significant established accomplishments and independently verifiable outcomes beyond routine responsibilities.',
    },
    {
      level: 'Young',
      title: 'Rising Achievers Awards',
      detail: '25',
      description: 'Emerging Contribution',
      eligibility: 'Ordinarily age 35 or below on 26 December 2026, with notable early achievement and demonstrated promise. Career stage and evidence take precedence over age alone.',
    },
  ],
  allocation: [
    { division: 'Scientific Disciplines (Indian Science Congress Framework)', categories: 14, senior: 14, midCareer: 14, young: 14, total: 42 },
    { division: 'Economics & Public Policy', categories: 1, senior: 1, midCareer: 1, young: 1, total: 3 },
    { division: 'Literature & Languages', categories: 2, senior: 2, midCareer: 2, young: 2, total: 6 },
    { division: 'Architecture & Design', categories: 1, senior: 1, midCareer: 1, young: 1, total: 3 },
    { division: 'Psychology', categories: 1, senior: 1, midCareer: 1, young: 1, total: 3 },
    { division: 'Sociology & Anthropology', categories: 1, senior: 1, midCareer: 1, young: 1, total: 3 },
    { division: 'Human Rights & Social Justice', categories: 1, senior: 1, midCareer: 1, young: 1, total: 3 },
    { division: 'Journalism & Media', categories: 1, senior: 1, midCareer: 1, young: 1, total: 3 },
    { division: 'Education', categories: 1, senior: 1, midCareer: 1, young: 1, total: 3 },
    { division: 'Law & Constitutional Studies', categories: 1, senior: 1, midCareer: 1, young: 1, total: 3 },
    { division: 'Holistic Health', categories: 1, senior: 1, midCareer: 1, young: 1, total: 3 },
  ],
  allocationNote: 'On the allocation chart, Senior is the Distinguished Fellows Award, Mid-career is the Excellence Award, and Young is the Rising Achievers Award. Economics & Public Policy has one seat at each recognition level.',
  divisionNote: 'Recognition seats are presented under three divisions: 25 lifetime, 25 established, and 25 emerging contributions.',
  totalLabel: '25 seats at each recognition level (Senior, Mid-career, Young) = 75 recipients',
  eligibilityIntro: 'Nominations are open to individuals from India and other countries. Nominees must provide credible evidence of significant contribution. Formal degrees need not be mandatory for suitable practice-based fields such as literature, journalism, and social service.',
  eligibilityRules: [
    { title: 'Who may be nominated', detail: 'Scientists, researchers, academicians, healthcare professionals, engineers, economists, architects, psychologists, sociologists, authors, journalists, social reformers, legal professionals, educators, and independent innovators.' },
  ],
  contributionRules: [
    { field: 'Scientific, medical, and engineering fields', detail: 'Original research, validated innovations, peer-reviewed scholarship, patents, clinical advances, or demonstrable technical impact.' },
    { field: 'Economics and public policy', detail: 'Economic scholarship, policy analysis, institutional reforms, or measurable development outcomes.' },
    { field: 'Literature and languages', detail: 'Original writing, translation, criticism, language preservation, or substantial literary scholarship.' },
    { field: 'Architecture and design', detail: 'Completed works, design innovation, sustainable construction, heritage conservation, or planning achievements.' },
    { field: 'Psychology and sociology', detail: 'Original research, evidence-based practice, behavioural scholarship, social interventions, or community impact.' },
    { field: 'Human rights and social justice', detail: 'Documented advocacy, protection of rights, social reform, humanitarian initiatives, or measurable community benefit.' },
    { field: 'Journalism and media', detail: 'Credible public-interest reporting, investigative work, editorial contributions, documentaries, or ethical media innovation.' },
    { field: 'Education and law', detail: 'Teaching innovation, educational research, legal scholarship, constitutional studies, access to justice, or legal reform.' },
    { field: 'Traditional medicine and holistic health', detail: 'Documented clinical practice, integrative care models, traditional medicine scholarship, wellness research, or measurable community health outcomes.' },
  ],
  nominationDocuments: [
    'A completed nomination form',
    'A curriculum vitae or professional profile',
    'An achievement statement of up to 1,000 words',
    'Evidence of relevant qualification or experience',
    'Selected publications, projects, or documented outputs',
    'Professional references where required',
    'A declaration of authenticity and accuracy',
  ],
  evaluation: [
    { parameter: 'Originality and significance of contribution', marks: 30 },
    { parameter: 'Documented professional or societal impact', marks: 25 },
    { parameter: 'Quality and strength of supporting evidence', marks: 20 },
    { parameter: 'Leadership and sustained contribution', marks: 15 },
    { parameter: 'Ethics and professional integrity', marks: 10 },
  ],
  qualifyingScores: 'Recommended minimum qualifying scores: Distinguished Fellows 80, Excellence 75, and Rising Achievers 70.',
  selectionNote: 'Nominations are screened for eligibility, verified, and reviewed by independent assessors. The committee may request further evidence, reject an inaccurate submission, or withhold an award when the required standard is not met.',
  committee: [
    {
      name: 'Dr. Hemachandran Ravikumar',
      role: 'Chief Advisor',
      organisation: 'International Forum of Scientists and Mental Health Professionals (IFSMHP)',
      affiliation: 'Founder & Director, N&H Research Park, Chennai · Ambassador, Royal Society of Biology (UK)',
      tagline: 'Scientist | Research Leader | Author | MRSB (UK) | RSci (UK)',
      photoKey: 'hemachandran-ravikumar',
      summary: [
        'Dr. Hemachandran Ravikumar is an interdisciplinary scientist working across biology, space science, healthcare innovation, and sound-based wellness research. He is Founder and Director of N&H Research Park in Chennai, and serves as an Ambassador of the Royal Society of Biology (UK) and a Registered Scientist (RSci) with the UK Science Council.',
        'His public record includes the Best Poster (Scientist) Award at the Indian Science Congress (2018), authorship of Secrets of Society (recognised for fastest book writing), the Excellency of Research Award (2021), and the Karmaveer Chakra Medal (2023) in association with ICONGO / UNDP-linked recognition. He also leads the International Youth Research Foundation as President.',
        'He has published widely on topics including sound-frequency and meditative wellness, nutraceuticals, healthcare models, and space logical analytics, and continues to mentor early-career researchers through national and international collaborations.',
      ],
      highlights: [
        { label: 'Research articles & books', value: '51' },
        { label: 'RSB Ambassador since', value: '2023' },
        { label: 'Registered Scientist (UK)', value: 'RSci' },
        { label: 'IYRF President since', value: '2018' },
      ],
      milestones: [
        {
          title: 'Royal Society of Biology Ambassador — UK',
          detail: 'Serving as RSB Ambassador and continuing as MRSB (UK), with Registered Scientist (RSci) recognition from the UK Science Council since 2023.',
        },
        {
          title: 'Karmaveer Chakra Medal — 2023',
          detail: 'Recognised for public-service and leadership contributions through the Karmaveer Chakra / Rex Karmaveer Global Fellowship pathway associated with ICONGO.',
        },
        {
          title: 'Indian Science Congress Best Poster — 2018',
          detail: 'Awarded Best Poster (Scientist) by the Government of India during the Indian Science Congress for work in Earth System Sciences.',
        },
      ],
      identifiers: [
        { label: 'ORCID 0000-0003-3548-4327', href: 'https://orcid.org/0000-0003-3548-4327' },
        { label: 'Scopus Author ID 60141271600' },
        { label: 'LinkedIn', href: 'https://www.linkedin.com/in/hemachandran-ravikumar-mrsb-rsci-uk-a03891413' },
      ],
    },
    {
      name: 'Lt. Dr. Yaseen Ismail Shaikh',
      role: 'Organising Committee Secretary',
      organisation: 'International Forum of Scientists and Mental Health Professionals (IFSMHP)',
      affiliation: "MCE's Abeda Inamdar Senior College (Autonomous), Azam Campus, Pune",
      tagline: 'Scientist | Researcher | Academician | NCC Officer | Mentor',
      photoKey: 'yaseen-shaikh',
      summary: [
        "Lt. Dr. Yaseen Ismail Shaikh is a distinguished academician, scientist and interdisciplinary researcher, and Assistant Professor in the Department of Chemistry at MCE's Abeda Inamdar Senior College (Autonomous), Azam Campus, Pune. He also serves as Associate NCC Officer with the Army Wing of the 59 Maharashtra Battalion NCC, Pune, and as In-charge Director of Physical Education at the institution.",
        'His research interests include nanomaterials, green and sustainable chemistry, bio-inspired nanoparticle synthesis, organic and heterocyclic chemistry, multicomponent reactions, computational chemistry, molecular docking, and biological applications of nanomaterials, including antimicrobial, environmental, veterinary and healthcare work.',
        'He holds a Ph.D. in Chemistry from Savitribai Phule Pune University (2018), with an M.Sc. and M.Phil. in Chemistry, a B.Ed. and an MBA. He qualified CSIR-NET in 2011, securing the 28th rank among 784 candidates. He has taught in higher education since 2010 and at Abeda Inamdar Senior College since July 2017.',
        'His scholarly record includes research publications, intellectual-property contributions, and the academic book Determination Potentiometric of Stability Constant Nicotinamide and Penicillamine (2024). Through teaching, research mentoring and NCC leadership, he works to connect scientific progress with education, sustainability and society.',
      ],
      highlights: [
        { label: 'Chemistry papers', value: '52' },
        { label: 'Papers beyond chemistry', value: '10' },
        { label: 'Intellectual-property contributions', value: '4' },
        { label: 'Conference abstracts', value: '51' },
      ],
      milestones: [
        {
          title: 'Republic Day Parade, New Delhi — January 2024',
          detail: 'Two NCC cadets under his mentorship were selected to participate in the Republic Day Parade in New Delhi.',
        },
        {
          title: "Prime Minister's Rally — January 2026",
          detail: "One NCC cadet was selected for the Republic Day-related national-level Prime Minister's Rally.",
        },
        {
          title: 'Youth Exchange Programme',
          detail: 'Two NCC cadets were selected for international Youth Exchange Programmes, in Mauritius and Bhutan.',
        },
      ],
      identifiers: [
        { label: 'ORCID 0000-0002-3760-548X', href: 'https://orcid.org/0000-0002-3760-548X' },
        { label: 'Scopus Author ID 37162213600' },
        { label: 'Web of Science AAN-4175-2021' },
      ],
    },
  ],
};
