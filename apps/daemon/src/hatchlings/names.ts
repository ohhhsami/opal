// A newcomer's name (plan/06-hatchlings-and-stork.md, The stork): put together from sounds, new each time, by the
// daemon. No model is asked and no list is read out: both hand the same few names to every egg.

/** A number from 0 up to 1, as `Math.random` gives. A test passes its own so a name can be told in advance. */
export type Rng = () => number;

const SINGLE = ["b", "d", "f", "g", "h", "j", "k", "l", "m", "n", "p", "r", "s", "t", "v", "w", "y", "z"];
const BLENDS = ["bl", "br", "ch", "dr", "fl", "fr", "gl", "gr", "kl", "pl", "pr", "qu", "sh", "sk", "st", "tr"];
const VOWELS = ["a", "e", "i", "o", "u"];
const MIDS = ["b", "d", "f", "g", "k", "l", "m", "n", "p", "r", "s", "t", "v", "z"];
const KNOTS = ["bb", "dd", "ll", "mm", "nn", "tt", "lk", "lm", "lv", "mb", "nd", "nk", "nz", "rk", "rl", "rm", "rn", "rv", "sk"];
/** How two syllables end: open, which is most of them, or closed. */
const OPEN = ["a", "a", "a", "i", "i", "i", "o", "o", "o", "u", "u"];
const CLOSED = ["an", "en", "ix", "on"];
/** How one syllable ends. Only endings few words have, so a name is not heard as something said: Finn, Dax, Tov, Jubb. */
const CODAS = ["x", "z", "v", "nn", "bb", "mm"];

/** Never anywhere in a name. */
const ROUGH = [
  "anal", "anus", "ass", "bimb", "bomb", "bub", "bum", "but", "chink", "chut", "dam", "dark", "dik", "dop", "dork", "drug", "dum", "dup", "fag", "fak", "fap", "fat",
  "fik", "flab", "fod", "fok", "fuk", "futa", "fux", "gag", "gand", "germ", "glum", "harm", "hiv", "homo", "hor", "jap", "jeb", "jerk", "jiz", "kak", "kil", "klux", "kok", "kuk",
  "kum", "kun", "kurv", "kus", "kut", "lez", "nazi", "nig", "nip", "nob", "nutt", "pask", "pedo", "pelv", "peni", "perv", "pillu", "pis", "pork", "porn", "pub",
  "puk", "pus", "put", "rap", "sex", "shit", "sik", "skit", "skum", "slag", "slav", "slob", "slum", "slut", "snob", "snot", "stab", "stup", "sux", "thot", "tit",
  "tran", "urin", "vag", "vitt", "vom", "vulv", "wank", "wop", "worm",
];
/** Never the whole of one: a word that would be heard as speech when the hatchling is called, an unfortunate one in some language, or a name that is somebody's. */
const WORDS = new Set(`
  blax box chav chix chubb div dix dox druz duz fax fix flex flux fromm giv gov grabb hav hex himm hiz hoz klann kox kuz lav lax lov luv mamm mix momm mumm
  nix plann pov pox prev quiz rev runn sez shiz shov shuv six skabb skamm skann skinn skuz summ suv tax tiz trimm vex wax wix wuz zebb zibb
  abo ado agin ago also amen ammo ano anon armi babi babo baka bambi baton began benzo beta biden bobo bodo boko bolix bozo bravo brazen briton broken buda
  buli bunda burma busu chili china chosen dada dadi dago data debu dego demo demon diva divan dodo dozen drama driven droga dubi dudu dura duski ego elmo
  elon emo era ero eta even falo fani fella felon fendi feto fetu fifa figa fitta fomo foni frodo frozen fupa gamma gamo gasi giga girli given gluten gomi
  guru halo hello hero hindi hindu hobo honda honki human hunki hutu into iran iron iso java judo junki kaga kago kanon karen kasu kilo kinki kinko kolo
  kolon koran kuli kulo kutta kutti laden lamo larva lego lemon liken limo linen loda lodu logo logon loli lumen mama mamon manko mega melon memo menu meta
  mini mofo mono moron nada nano nemo nikon oman omen onan onto open oven pagan panzi papa perki peski pika pinko pipi pirla pito plaza pluto polla polo
  ponzi popo prada prison promo proven pupu quasi quiki randi remix repo ripen risen riski roman sado salon sambo satan sedan sega semen semi seven shabi
  shaken shaven silo simba siren siri skata soda sofa solo stasi stolen studi sudan sudo suka sulki surli susu taken tatti teta tizi tofu token turki turko
  ufo undo unix unko upon usa uti uzi vegan veto villa visa volvo wagon waken widen wifi wiki wino woken woman women woven yemen yoda yoga zebi zero zibi
  zizi zona zulu
`.trim().split(/\s+/));

const pick = <T>(list: readonly T[], rng: Rng): T => list[Math.min(list.length - 1, Math.floor(rng() * list.length))]!;
const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

/** Whether these sounds go together: one knot of consonants a name, and no sound said twice running. */
function fits(start: string, mid: string, tail: string): boolean {
  const blend = start.length > 1, knot = mid.length > 1, closed = tail.length > 1;
  if (knot && (blend || closed)) return false;
  if (closed && tail[1] === mid) return false;
  if (blend && start.includes(mid)) return false;
  return !(knot && mid[0] !== mid[1] && start === mid[0]);
}

/** One name as the sounds fall: one syllable now and then, mostly two, sometimes starting on a vowel. Empty when they did not go together. */
function compose(rng: Rng): string {
  const start = pick(rng() < 0.7 ? SINGLE : BLENDS, rng), vowel = pick(VOWELS, rng), shape = rng();
  if (shape < 0.16) return start + vowel + pick(CODAS, rng);
  const open = shape < 0.26 ? "" : start;
  const mid = pick(rng() < 0.7 ? MIDS : KNOTS, rng), tail = pick(rng() < 0.75 ? OPEN : CLOSED, rng);
  return fits(open, mid, tail) ? open + vowel + mid + tail : "";
}

/** Whether a word may be a name at all: three to six letters, sayable, and neither rough nor ordinary. */
export function sayable(word: string): boolean {
  const w = word.toLowerCase();
  if (w.length < 3 || w.length > 6 || !/^[a-z]+$/.test(w) || /qu[ou]/.test(w)) return false;
  return !WORDS.has(w) && !ROUGH.some((r) => w.includes(r));
}

/** One letter apart, or the same: two such names are one name when said aloud. */
function alike(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** Every name there could be, in a fixed order. */
export function everyName(): string[] {
  const all = new Set<string>();
  for (const s of ["", ...SINGLE, ...BLENDS]) for (const v of VOWELS) for (const m of [...MIDS, ...KNOTS]) for (const t of [...OPEN, ...CLOSED]) if (fits(s, m, t)) all.add(s + v + m + t);
  for (const s of [...SINGLE, ...BLENDS]) for (const v of VOWELS) for (const c of CODAS) all.add(s + v + c);
  return [...all].filter(sayable).map(cap);
}

/**
 * A name for a newcomer: capitalised, three to six letters, one or two syllables, and none of `taken` (the names
 * in the egg and on arrival cards still waiting), compared without case. It also keeps a letter away from each of
 * them while it can, so two hatchlings are never called nearly the same.
 */
export function newName(taken: Iterable<string | null | undefined> = [], rng: Rng = Math.random): string {
  const have = [...taken].flatMap((n) => (n ? [n.trim().toLowerCase()] : []));
  for (let i = 0; i < 120; i++) {
    const name = compose(rng);
    if (sayable(name) && !have.some((n) => (i < 90 ? alike(n, name) : n === name))) return cap(name);
  }
  // Chance kept landing on what is taken: the first that is free, in order.
  return everyName().find((name) => !have.includes(name.toLowerCase())) ?? `H${have.length}`;
}

/**
 * The name the owner asked for: the one in a requested hatchling's file, when the owner's own words hold it and
 * nobody here has it. Any other name in a file is a model's pick, and models pick the same few every time.
 */
export function askedName(name: string | null | undefined, said: string | undefined, taken: Iterable<string | null | undefined> = []): string | null {
  const want = name?.trim();
  if (!want || !said) return null;
  const lower = want.toLowerCase();
  if ([...taken].some((n) => n?.trim().toLowerCase() === lower)) return null;
  const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(" ");
  return ` ${words(said)} `.includes(` ${words(want)} `) && words(want) ? want : null;
}
