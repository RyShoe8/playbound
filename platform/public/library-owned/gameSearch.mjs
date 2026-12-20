// Shared by the website and offline launcher. Never fetch or expand the
// caller's set of visible games here.
const numerals = new Map(["i","ii","iii","iv","v","vi","vii","viii","ix","x"].map((n,i) => [n, String(i+1)]));
function normalize(value) {
  return String(value || "").replace(/[™®]/g, "").normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "")
    .replace(/['’]/g, "").replace(/&/g, " and ")
    .replace(/(\p{L})(\d)/gu, "$1 $2").replace(/(\d)(\p{L})/gu, "$1 $2")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function variants(name) {
  const text = normalize(name);
  if (!text) return [];
  const words = text.split(" ");
  const numbered = words.map((w,i) => i > 0 && w !== "i" ? numerals.get(w) || w : w).join(" ");
  return numbered === text ? [text] : [text, numbered];
}

// One insertion, deletion, substitution or adjacent transposition. Restrict
// this to longer words so short titles and sequel numbers remain distinct.
function near(a, b) {
  if (a.length < 5 || b.length < 4 || Math.abs(a.length-b.length) > 1 || /\d/.test(a+b)) return false;
  let i=0;
  while (i<a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.length > b.length
    ? a.slice(i+1) === b.slice(i) : a.slice(i) === b.slice(i+1);
  return a.slice(i+1) === b.slice(i+1) ||
    (a[i] === b[i+1] && a[i+1] === b[i] && a.slice(i+2) === b.slice(i+2));
}

function initialism(words) {
  return words.map(w => /^\d+$/.test(w) ? w : w[0]).join("");
}

function abbreviation(words, compact, tokens) {
  if (compact.length < 2 || words.length < 2) return false;
  const initials = initialism(words);
  // Keep short initials anchored to the start. Longer ones can also
  // refer to a subtitle, e.g. "JK2" in "Star Wars Jedi Knight II".
  if (initials.startsWith(compact) || (compact.length >= 3 && initials.endsWith(compact))) return true;
  if (tokens.length === 2 && words[0] === tokens[0] && tokens[1].length >= 2) {
    return initialism(words.slice(1)).startsWith(tokens[1]);
  }
  return false;
}

function scoreName(name, query, compact, tokens) {
  if (query === name) return 100;
  const joined = name.replaceAll(" ", "");
  if (compact === joined) return 96;
  const words = name.split(" ");
  const match = token => words.some(w => w === token ||
    (!/^\d+$/.test(token) && (tokens.length === 1 || token.length >= 3) && w.startsWith(token)));
  const numbersMatch = tokens.every(t => !/^\d+$/.test(t) || match(t));
  if (numbersMatch && joined.startsWith(compact)) return 88;
  if (numbersMatch && (" " + name).includes(" " + query)) return 82;
  if (tokens.every(match) && new Set(tokens).size === tokens.length) return 78;
  if (numbersMatch && (abbreviation(words,compact,tokens) ||
      abbreviation(words.filter(w => !["the","and","of","a"].includes(w)),compact,tokens))) return 75;
  if (numbersMatch && compact.length >= 4 && joined.includes(compact)) return 68;
  if (near(compact,joined) || (tokens.some(t => !match(t)) && tokens.every(t => match(t) || words.some(w => near(t,w))))) return 45;
  return 0;
}

function metadataScore(game, names, query, tokens) {
  const metadata = normalize([game.developerSlug, game.tagline || game.blurb,
    ...(game.genres || []), ...(game.tags || []), ...(game.features || [])].join(" "));
  const containsPhrase = value => (" " + value + " ").includes(" " + query + " ");
  if (query.length >= 3 && containsPhrase(metadata)) return 35;

  const fields = [...names, metadata].join(" ").split(" ");
  const hasToken = t => fields.some(w => w === t ||
    (t.length >= 4 && !/^\d+$/.test(t) && w.startsWith(t)));
  if (new Set(tokens).size === tokens.length && tokens.every(hasToken)) return 30;
  return query.length >= 5 && containsPhrase(normalize(game.description)) ? 10 : 0;
}

export function rankGames(games, input, { titlesOnly = false } = {}) {
  const raw = String(input || "").trim().slice(0, 100);
  if (!raw) return games.slice();
  // Search the numeric form only so "II" cannot prefix-match "III".
  const query = variants(raw).at(-1);
  if (!query) return [];
  const compact = query.replaceAll(" ", "");
  const tokens = query.split(" ");
  const scored = [];
  for (const game of games) {
    const title = variants(game.title || game.slug);
    const names = game.searchAliases ?? game.aliases;
    const aliases = Array.isArray(names) ? names.flatMap(variants) : [];
    let score = 0;
    for (const name of title) score = Math.max(score, scoreName(name, query, compact, tokens));
    for (const name of aliases) score = Math.max(score, scoreName(name, query, compact, tokens) - 6);
    if (!titlesOnly && score < 35) {
      score = Math.max(score, metadataScore(game, [...title, ...aliases], query, tokens));
    }
    if (score) scored.push({game, score});
  }
  return scored.sort((a,b) => b.score - a.score ||
    String(a.game.title).localeCompare(String(b.game.title))).map(row => row.game);
}
