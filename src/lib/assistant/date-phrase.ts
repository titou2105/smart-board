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
  ["septembre", "september", "sept", "sep"],
  ["octobre", "october", "oct"],
  ["novembre", "november", "nov"],
  ["décembre", "decembre", "déc", "december", "dec"],
];

const WEEKDAY = `(?:${WEEKDAYS.flat().join("|")})`;
const MONTH = `(?:${MONTHS.flat().join("|")})`;

// "\b" does not know accented letters ("août"), hence these word limits.
const START = "(?<![\\p{L}\\p{N}])";
const END = "(?![\\p{L}\\p{N}])";
const AFTERNOON = "(?:apr[èe]s-midi)";
/** "demain matin", "Friday night": goes away with the date. */
const PART_OF_DAY = `(?:\\s+(?:matin|midi|${AFTERNOON}|soir|morning|afternoon|evening|night)${END})?`;
const NEXT = "(?:\\s+(?:prochain|qui vient))?";
const YEAR = "(?:,?\\s+(?<year>\\d{4}))?";
/** "vendredi 18 décembre", "Friday, December 18": the weekday is only a reminder, the date decides. */
const OPTIONAL_WEEKDAY = `(?:${WEEKDAY},?\\s+(?:the\\s+)?)?`;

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

/** A calendar date; without a year, the next time it comes. A past date is not a due date: null. */
function calendarDate(day: number, month: number, year: string | undefined, today: string): string | null {
  const thisYear = Number(today.slice(0, 4));
  // Up to 8 years ahead, only so that "29 février" finds the next leap year.
  const years = year ? [Number(year)] : Array.from({ length: 9 }, (_, offset) => thisYear + offset);
  for (const candidate of years) {
    const date = [String(candidate), String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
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
  pattern(`(?:apr[èe]s[-\\s]demain|(?:the\\s+)?day\\s+after\\s+tomorrow)${PART_OF_DAY}`, (_, today) => addDays(today, 2)),
  pattern(`(?:demain|tomorrow)${PART_OF_DAY}`, (_, today) => addDays(today, 1)),
  pattern(`(?<weekday>${WEEKDAY})${NEXT}${PART_OF_DAY}`, ({ weekday }, today) => nextWeekday(weekday!, today)),
  pattern(`(?<weekday>${WEEKDAY})\\s+(?:de\\s+la\\s+semaine\\s+prochaine|(?:of\\s+)?next\\s+week)`, ({ weekday }, today) =>
    weekdayOfNextWeek(weekday!, today),
  ),
  // "20 décembre", "1er janvier 2027", "20th of December"
  pattern(
    `${OPTIONAL_WEEKDAY}(?<day>\\d{1,2})(?:er|st|nd|rd|th)?\\s+(?:of\\s+)?(?<month>${MONTH})${YEAR}${NEXT}${PART_OF_DAY}`,
    namedMonthDate,
  ),
  // "December 20", "Dec 20th, 2026"
  pattern(`${OPTIONAL_WEEKDAY}(?<month>${MONTH})\\s+(?:the\\s+)?(?<day>\\d{1,2})(?:st|nd|rd|th)?${YEAR}${PART_OF_DAY}`, namedMonthDate),
  // "23/12": two digits for the month, or "24/7" and "1/2" would be dates.
  pattern(`${OPTIONAL_WEEKDAY}(?<first>\\d{1,2})/(?<second>\\d{2})(?!/)${PART_OF_DAY}`, numericDate),
  pattern(`${OPTIONAL_WEEKDAY}(?<first>\\d{1,2})[/.-](?<second>\\d{1,2})[/.-](?<year>\\d{4})${PART_OF_DAY}`, numericDate),
  pattern("(?<iso>\\d{4}-\\d{2}-\\d{2})", ({ iso }, today) => (isIsoDate(iso!) && iso! >= today ? iso! : null)),
];

const ARTICLES = "le|la|du|de|des|au|à|ce|cet|the|this|next|coming|of|on|to";

/** Small words that only introduce the date, removed with it: "avant le", "d'ici", "by", "on". */
const INTRODUCTION = new RegExp(
  `${START}(?:(?:au plus tard|avant|pour|jusqu['’](?:à|au)|dès|d['’]ici|no later than|by|before|until|for|due|starting|end|${ARTICLES})\\s+|d['’])+$`,
  "iu",
);

/** Same after the date: "vendredi au plus tard". */
const CONCLUSION = /^\s+(?:au plus tard|at the latest)(?![\p{L}\p{N}])/iu;

/** The date is not when the task is due: a repeated day, the past, a start, one of two dates, or a name ("Black Friday"). */
const EXCLUDED_BEFORE = new RegExp(
  `${START}(?:chaque|tous les|every|each|last|past|depuis|since|après|after|à partir|from|entre|between|ou|or|et|and|black|good)\\s+(?:(?:${ARTICLES})\\s+)*$`,
  "iu",
);
/**
 * Same after the date, plus phrases this reader would get wrong: "vendredi en huit",
 * "vendredi 8" (a day of the month, unlike "vendredi 8 h"), "Friday's meeting", "samedi ou dimanche".
 */
const EXCLUDED_AFTER = new RegExp(
  [
    `^['’]s${END}`,
    `^\\s+(?:derni[èe]re?|pass[ée]|last|saint|en huit|en quinze)${END}`,
    `^\\s+\\d{1,2}(?![\\p{L}\\d:])(?!\\s*(?:h|heures?|am|pm)${END})`,
    `^\\s+(?:ou|or|et|and|à|au|to)\\s+(?:le\\s+)?(?:${WEEKDAY}|demain|tomorrow|\\d{1,2}(?:er)?\\s+${MONTH})${END}`,
  ].join("|"),
  "iu",
);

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

/** Reads the first usable date of the sentence, and gives the sentence back without it. */
export function extractDatePhrase(sentence: string, today: string): DatePhrase {
  const text = sentence.normalize("NFC").trim(); // some keyboards send "é" as two characters
  for (const { start, end, dueDate } of findMatches(text, today)) {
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
