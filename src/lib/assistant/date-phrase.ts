import { addDays } from "@/core/due-groups";
import { isIsoDate } from "@/core/task";

/**
 * Finds a due date in a sentence, in French or in English, without any AI (US-19.4).
 * Only used by the mock assistant: the real ones let Claude read the sentence.
 *
 * It knows a few common phrases (today, tomorrow, a weekday, a precise date). When in doubt ("every Monday",
 * "last Friday"), it finds nothing: the app then asks for the date, which is better than a wrong one.
 */
export interface DatePhrase {
  /** YYYY-MM-DD, or null when the sentence gives no usable date. */
  dueDate: string | null;
  /** The sentence without its date phrase; the whole sentence when there is no date. */
  rest: string;
}

// Index = day of the week, as in Date.getUTCDay().
const WEEKDAYS = [
  ["dimanche", "sunday"],
  ["lundi", "monday"],
  ["mardi", "tuesday"],
  ["mercredi", "wednesday"],
  ["jeudi", "thursday"],
  ["vendredi", "friday"],
  ["samedi", "saturday"],
];

// Index = month - 1.
const MONTHS = [
  ["janvier", "janv", "january", "jan"],
  ["février", "fevrier", "févr", "fevr", "february", "feb"],
  ["mars", "march"],
  ["avril", "avr", "april", "apr"],
  ["mai", "may"],
  ["juin", "june"],
  ["juillet", "juil", "july"],
  ["août", "aout", "august", "aug"],
  ["septembre", "september", "sep"],
  ["octobre", "october", "oct"],
  ["novembre", "november", "nov"],
  ["décembre", "decembre", "déc", "december", "dec"],
];

const WEEKDAY = `(?:${WEEKDAYS.flat().join("|")})`;
const MONTH = `(?:${MONTHS.flat().join("|")})`;
/** "déc." */
const NAMED_MONTH = `(?<month>${MONTH})\\.?`;

// "\b" does not know accented letters ("août"), hence these word limits. The "end" of "week-end" is not a word either.
const START = "(?<![\\p{L}\\p{N}]|[\\p{L}\\p{N}]-)";
const END = "(?![\\p{L}\\p{N}])";
const AFTERNOON = "(?:apr[èe]s-midi)";
/** "demain matin", "Friday night": goes away with the date. */
const PART_OF_DAY = `(?:\\s+(?:matin|midi|${AFTERNOON}|soir|morning|afternoon|evening|night)${END})?`;
const NEXT = "(?:\\s+(?:prochain|qui vient))?";
const YEAR = "(?:,?\\s+(?<year>\\d{4}))?";
/** "vendredi 18 décembre", "Friday, December 18": the weekday is only a reminder, the date decides. */
const OPTIONAL_WEEKDAY = `(?:${WEEKDAY},?\\s+(?:(?:le|the)\\s+)?)?`;

type Groups = Record<string, string | undefined>;

interface Pattern {
  regex: RegExp;
  /** The date meant by the phrase, or null when it is not a real or a usable one. */
  resolve: (groups: Groups, today: string) => string | null;
}

function pattern(source: string, resolve: Pattern["resolve"]): Pattern {
  return { regex: new RegExp(START + source + END, "giu"), resolve };
}

function indexOfName(names: string[][], name: string): number {
  return names.findIndex((aliases) => aliases.includes(name.toLowerCase()));
}

/** The next such weekday, never today: on a Friday, "vendredi" is in 7 days (today is said "aujourd'hui"). */
function nextWeekday(name: string, today: string): string {
  const daysAhead = (indexOfName(WEEKDAYS, name) - weekdayOf(today) + 7) % 7;
  return addDays(today, daysAhead || 7);
}

/** "vendredi de la semaine prochaine": weeks start on Monday. */
function weekdayOfNextWeek(name: string, today: string): string {
  const sinceMonday = (day: number) => (day + 6) % 7;
  const nextMonday = addDays(today, 7 - sinceMonday(weekdayOf(today)));
  return addDays(nextMonday, sinceMonday(indexOfName(WEEKDAYS, name)));
}

function weekdayOf(isoDate: string): number {
  return new Date(isoDate + "T00:00:00Z").getUTCDay();
}

/** Without a year, a day this close behind is meant as past ("la facture du 3 décembre"), not as next year. */
const RECENT_PAST_DAYS = 60;

function toIsoDate(day: number, month: number, year: number): string {
  return [String(year), String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
}

/** A calendar date; without a year, the next time it comes. A past date is not a due date: null. */
function calendarDate(day: number, month: number, year: string | undefined, today: string): string | null {
  const thisYear = Number(today.slice(0, 4));
  if (!year) {
    const recentPast = addDays(today, -RECENT_PAST_DAYS);
    const isRecent = [thisYear - 1, thisYear].some((candidate) => {
      const date = toIsoDate(day, month, candidate);
      return date >= recentPast && date < today;
    });
    if (isRecent) return null;
  }
  // Up to 8 years ahead, only so that "29 février" finds the next leap year.
  const years = year ? [Number(year)] : Array.from({ length: 9 }, (_, offset) => thisYear + offset);
  for (const candidate of years) {
    const date = toIsoDate(day, month, candidate);
    if (isIsoDate(date) && date >= today) return date;
  }
  return null;
}

function namedMonthDate({ day, month, year }: Groups, today: string): string | null {
  return calendarDate(Number(day), indexOfName(MONTHS, month!) + 1, year, today);
}

/** Day first, as in France; month first only when it cannot be anything else ("12/23"). */
function numericDate({ first, second, year }: Groups, today: string): string | null {
  const [a, b] = [Number(first), Number(second)];
  return b > 12 ? calendarDate(b, a, year, today) : calendarDate(a, b, year, today);
}

const PATTERNS: Pattern[] = [
  pattern(
    `(?:aujourd['’]hui|today|tonight|ce\\s+(?:matin|midi|soir)|cet\\s+${AFTERNOON}|this\\s+(?:morning|afternoon|evening))`,
    (_, today) => today,
  ),
  pattern(`(?:apr[èeé]s[-\\s]demain|(?:the\\s+)?day\\s+after\\s+tomorrow)${PART_OF_DAY}`, (_, today) => addDays(today, 2)),
  pattern(`(?:demain|tomorrow)${PART_OF_DAY}`, (_, today) => addDays(today, 1)),
  pattern(`(?<weekday>${WEEKDAY})${NEXT}${PART_OF_DAY}`, ({ weekday }, today) => nextWeekday(weekday!, today)),
  pattern(`(?<weekday>${WEEKDAY})\\s+(?:de\\s+la\\s+semaine\\s+prochaine|(?:of\\s+)?next\\s+week)`, ({ weekday }, today) =>
    weekdayOfNextWeek(weekday!, today),
  ),
  pattern(`(?:la\\s+semaine\\s+prochaine|next\\s+week),?\\s+(?:on\\s+)?(?<weekday>${WEEKDAY})${PART_OF_DAY}`, ({ weekday }, today) =>
    weekdayOfNextWeek(weekday!, today),
  ),
  // "20 décembre", "1er janvier 2027", "20th of December"
  pattern(
    `${OPTIONAL_WEEKDAY}(?<day>\\d{1,2})(?:er|st|nd|rd|th)?\\s+(?:of\\s+)?${NAMED_MONTH}${YEAR}${NEXT}${PART_OF_DAY}`,
    namedMonthDate,
  ),
  // "December 20", "Dec 20th, 2026"
  pattern(`${OPTIONAL_WEEKDAY}${NAMED_MONTH}\\s+(?:the\\s+)?(?<day>\\d{1,2})(?:st|nd|rd|th)?${YEAR}${PART_OF_DAY}`, namedMonthDate),
  // "23/12": two digits for the month, or "24/7" and "1/2" would be dates.
  pattern(`${OPTIONAL_WEEKDAY}(?<first>\\d{1,2})/(?<second>\\d{2})(?!/)${PART_OF_DAY}`, numericDate),
  pattern(`${OPTIONAL_WEEKDAY}(?<first>\\d{1,2})[/.-](?<second>\\d{1,2})[/.-](?<year>\\d{4})${PART_OF_DAY}`, numericDate),
  pattern("(?<iso>\\d{4}-\\d{2}-\\d{2})", ({ iso }, today) => (isIsoDate(iso!) && iso! >= today ? iso! : null)),
];

const ARTICLES = "le|la|du|de|des|au|à|ce|cet|the|this|next|coming|of|on|to";

/** Small words that only introduce the date, removed with it: "avant le", "d'ici", "by", "on". */
const INTRODUCTION = new RegExp(
  `${START}(?:(?:au plus tard|avant|pour|jusqu['’](?:à|au)|dès|d['’]ici|no later than|by|before|until|for|due|starting|fin|end|${ARTICLES})\\s+|d['’])+$`,
  "iu",
);

/** Same after the date: "vendredi au plus tard". */
const CONCLUSION = /^\s+(?:au plus tard|at the latest)(?![\p{L}\p{N}])/iu;

/** A number that goes on to a second one: "du 21 au 24 décembre", "December 20-27". */
const DAY_NUMBER = "\\d{1,2}(?:er|st|nd|rd|th)?";

/** The date is not when the task is due: a repeated day, the past, a start, a range, or a name ("Black Friday"). */
const EXCLUDED_BEFORE = new RegExp(
  [
    `${START}(?:chaque|tous les|every(?: other)?|each|last|past|depuis|since|après|after|à partir|from|entre|between|black|good)\\s+(?:(?:${ARTICLES})\\s+)*$`,
    `${START}${DAY_NUMBER}\\s*(?:au|à|to|ou|or|et|and|[-–/,])\\s*(?:(?:le|the)\\s+)?$`,
  ].join("|"),
  "iu",
);
/**
 * Same after the date, plus phrases this reader would get wrong: "vendredi en huit", "vendredi 8" or "Friday the 8th"
 * (a day of the month, unlike "vendredi 8 h"), "Friday's meeting", "un lundi sur deux".
 */
const EXCLUDED_AFTER = new RegExp(
  [
    `^['’]s${END}`,
    `^\\s+(?:derni[èe]re?|pass[ée]|last|saint|gras|en huit|en quinze|sur (?:deux|trois|\\d)|week|after next|de la semaine|of the week)${END}`,
    `^\\s+(?:(?:le|the|au|to)\\s+)?${DAY_NUMBER}(?![\\p{L}\\d:])(?!\\s*(?:h|heures?|am|pm)${END})`,
    `^[-–/]\\d`,
  ].join("|"),
  "iu",
);

/** What joins two dates that go together: a range, a choice, a move. Which one is due is anyone's guess. */
const LINK = /^\s*(?:au|à|to|ou|ou bien|or|et|and|[-–/,])\s*(?:(?:le|the|à|on)\s+)?$/iu;

interface Match {
  start: number;
  end: number;
  dueDate: string | null;
}

/** Every date phrase, in reading order. Where two overlap, the longest wins: "après-demain", not "demain". */
function findMatches(sentence: string, today: string): Match[] {
  const all = PATTERNS.flatMap(({ regex, resolve }) =>
    [...sentence.matchAll(regex)].map((match) => ({
      start: match.index,
      end: match.index + match[0].length,
      dueDate: resolve(match.groups ?? {}, today),
    })),
  ).sort((a, b) => a.start - b.start || b.end - a.end);

  const kept: Match[] = [];
  for (const match of all) {
    if (match.start >= (kept.at(-1)?.end ?? 0)) kept.push(match);
  }
  return kept;
}

/** Repairs the punctuation and the spaces left where the date was. */
function tidy(text: string): string {
  return text
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .replace(/ ([,.)])/g, "$1")
    .replace(/,(?:\s*,)+/g, ",")
    .replace(/^[\s,;:.–—-]+|[\s,;:–—-]+$/g, "");
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Leaves out the dates joined to another one: "samedi ou dimanche", "du 21 décembre au 2 janvier". */
function withoutLinkedDates(matches: Match[], text: string): Match[] {
  const linked = (left?: Match, right?: Match) => !!left && !!right && LINK.test(text.slice(left.end, right.start));
  return matches.filter((match, i) => !linked(matches[i - 1], match) && !linked(match, matches[i + 1]));
}

/** Reads the first usable date of the sentence, and gives the sentence back without it. */
export function extractDatePhrase(sentence: string, today: string): DatePhrase {
  const text = sentence.normalize("NFC").trim(); // some keyboards send "é" as two characters
  for (const { start, end, dueDate } of withoutLinkedDates(findMatches(text, today), text)) {
    const before = text.slice(0, start);
    const after = text.slice(end);
    if (!dueDate || EXCLUDED_BEFORE.test(before) || EXCLUDED_AFTER.test(after)) continue;

    const keptBefore = before.replace(INTRODUCTION, "");
    const rest = tidy(`${keptBefore} ${after.replace(CONCLUSION, "")}`);
    // "Demain, appeler le garage": the task now starts the title.
    return { dueDate, rest: keptBefore.trim() ? rest : capitalize(rest) };
  }
  return { dueDate: null, rest: text };
}
