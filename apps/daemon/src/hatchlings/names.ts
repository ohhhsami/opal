// The bus builds a name from the helper's topic (plan/06-hatchlings-and-bus.md).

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
const fold = (s: string): string => s.normalize("NFKD").toLowerCase().replace(/\p{M}+/gu, "");
const nameKey = (s: string): string => fold(s).replace(/[^\p{L}\p{N}]/gu, "");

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
  return word.length <= 6 && cleanName(word);
}

function cleanName(word: string): boolean {
  const w = word.toLowerCase();
  if (w.length < 3 || !/^[a-z]+$/.test(w) || /qu[ou]/.test(w)) return false;
  return !WORDS.has(w) && !ROUGH.some((r) => w.includes(r));
}

/** The same, one letter apart, or two adjacent letters swapped. */
function alike(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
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
  const have = [...taken].map((n) => nameKey(n ?? "")).filter(Boolean);
  for (let i = 0; i < 120; i++) {
    const name = compose(rng);
    if (sayable(name) && !have.some((n) => alike(n, name))) return cap(name);
  }
  // Chance kept landing on what is taken: the first that is free, in order.
  const free = everyName().find((name) => !have.some((n) => alike(n, name.toLowerCase())));
  if (!free) throw new Error("No distinct helper name found");
  return free;
}

const VOWEL_ENDINGS = ["ello", "ara", "io", "una", "ira", "ino", "ora", "ioso", "avi", "elle", "ima", "ian", "ias", "ito", "umi", "eno", "alis", "uri", "ani", "ulia", "iko", "ola", "era", "orae", "neas"];
const CONSONANT_ENDINGS = ["lo", "rio", "lina", "ni", "ra", "mina", "vo", "lia", "ro", "sio", "nello", "lumi", "mo", "ri", "na", "via", "taro", "leo", "mi", "lani", "sono", "rino", "ne", "zo", "bella"];

function topicStems(topic: string): string[] {
  const [first, second] = (fold(topic).match(/\p{L}+/gu) ?? []).filter((word) => /^[a-z]+$/.test(word));
  if (!first) return [];
  const stem = second ? first.slice(0, 2) + second.slice(0, 2) : first.slice(0, 3);
  return [...new Set([stem, first.slice(0, 3), first.slice(0, 2)])].filter((part) => part.length >= 2);
}

/** Up to three distinct candidates, best first. Topic labels are supplied in order of familiarity. */
export function topicNames(topics: readonly string[], taken: Iterable<string | null | undefined>, rng: Rng): string[] {
  const stems = topics.map(topicStems).filter((options) => options.length);
  const have = [...taken].map((n) => nameKey(n ?? "")).filter(Boolean);
  const candidates: { name: string; score: number }[] = [];
  const roots = [...new Set(stems.map(([first]) => first!))];
  const options = [...roots, ...roots, ...roots, ...new Set(stems.flat())];

  for (const stem of options) {
    if (candidates.length === 3) break;
    const endings = /[aeiou]$/.test(stem) ? CONSONANT_ENDINGS : VOWEL_ENDINGS;
    const start = Math.floor(rng() * endings.length);
    for (let i = 0; i < endings.length; i++) {
      const name = stem + endings[(start + i) % endings.length]!;
      if (!cleanName(name) || have.some((n) => alike(n, name))) continue;
      // Prefer familiar labels and readable sounds. Penalize longer names and uncommon consonant clusters.
      const sounds = name.replace(/(.)\1/g, "$1").replace(/ch|sh|ph|th/g, "c");
      const cluster = Math.max(0, ...Array.from(sounds.matchAll(/[^aeiouy]+/g), (m) => m[0].length));
      const topic = stems.findIndex((parts) => parts.includes(stem));
      const score = 12 - 2 * topic + (stems[topic]?.[0] === stem ? 2 : 0) - name.length - 3 * Math.max(0, cluster - 2);
      candidates.push({ name: cap(name), score });
      have.push(name);
      break;
    }
  }
  return candidates.sort((a, b) => b.score - a.score).map(({ name }) => name);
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
