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

function abbreviation(words, initials, compact, tokens) {
  if (compact.length < 2 || words.length < 2) return false;
  // Keep short initials anchored to the start. Longer ones can also
  // refer to a subtitle, e.g. "JK2" in "Star Wars Jedi Knight II".
  if (initials.startsWith(compact) || (compact.length >= 3 && initials.endsWith(compact))) return true;
  if (tokens.length === 2 && words[0] === tokens[0] && tokens[1].length >= 2) {
    return initialism(words.slice(1)).startsWith(tokens[1]);
  }
  return false;
}

function prepareName(name) {
  const words = name.split(" ");
  const significant = words.filter(w => !["the","and","of","a"].includes(w));
  return { name, joined: words.join(""), words, initials: initialism(words),
    significant, short: initialism(significant) };
}

function scoreName({ name, joined, words, initials, significant, short }, { query, compact, tokens, distinct, numbers }) {
  if (query === name) return 100;
  if (compact === joined) return 96;
  if (numbers.some(n => !words.includes(n))) return 0;
  if (joined.startsWith(compact)) return 88;
  if ((" " + name).includes(" " + query)) return 82;
  const match = token => words.includes(token) ||
    (token.length >= 3 && !numbers.includes(token) && words.some(w => w.startsWith(token)));
  if (tokens.length > 1 && distinct && tokens.every(match)) return 78;
  if (abbreviation(words, initials, compact, tokens) ||
      abbreviation(significant, short, compact, tokens)) return 75;
  if (compact.length >= 4 && joined.includes(compact)) return 68;
  if (compact.length < 5) return 0;
  if (near(compact, joined) || (tokens.length === 1
    ? words.some(w => near(query, w))
    : tokens.some(t => !match(t)) && tokens.every(t => match(t) || words.some(w => near(t, w))))) return 45;
  return 0;
}

function prepareGame(game, titlesOnly) {
  const title = variants(game.title || game.slug);
  const names = game.searchAliases ?? game.aliases;
  const aliases = Array.isArray(names) ? names.flatMap(variants) : [];
  const row = { game, title: title.map(prepareName), aliases: aliases.map(prepareName) };
  if (titlesOnly) return row;
  const metadata = normalize(game.searchTerms ?? [game.developerSlug, game.tagline || game.blurb,
    ...(game.genres || []), ...(game.tags || []), ...(game.features || [])].join(" "));
  return { ...row, metadata: " " + metadata + " ",
    fields: " " + [...title, ...aliases, metadata].join(" ") + " ",
    description: " " + normalize(game.description) + " " };
}

function metadataScore(row, query, tokens, distinct) {
  if (query.length >= 3 && row.metadata.includes(" " + query + " ")) return 35;
  if (!distinct) return 0;
  const hasToken = t => row.fields.includes(" " + t + (t.length >= 3 && !/^\d+$/.test(t) ? "" : " "));
  if (tokens.every(hasToken)) return 30;
  // Keep matches visible while the final word is still being typed (Linux r → rt → rts).
  // A partial number or Roman sequel must never select the next installment.
  const last = tokens.at(-1);
  if (tokens.length > 1 && last.length < 3 && !numerals.has(last) && /^\p{L}+$/u.test(last) &&
      row.fields.includes(" " + last) && tokens.slice(0, -1).every(hasToken)) return 25;
  if (query.length < 5) return 0;
  if (row.description.includes(" " + query + " ")) return 15;
  // Only use description words as supporting evidence for a structured match.
  return tokens.some(hasToken) && tokens.every(t => hasToken(t) ||
    (t.length >= 4 && !/^\d+$/.test(t) && row.description.includes(" " + t + " "))) ? 10 : 0;
}

// Prepare each name and field once for incremental searches. Each index owns
// exactly the caller's visible rows and returns the original objects.
export function createGameSearch(games, { titlesOnly = false } = {}) {
  const rows = games.map(game => prepareGame(game, titlesOnly));
  return input => {
    const raw = String(input || "").trim().slice(0, 100);
    if (!raw) return games.slice();
    // Search the numeric form only so "II" cannot prefix-match "III".
    const query = variants(raw).at(-1);
    if (!query) return [];
    const compact = query.replaceAll(" ", "");
    const tokens = query.split(" ");
    const distinct = new Set(tokens).size === tokens.length;
    const parts = { query, compact, tokens, distinct, numbers: tokens.filter(t => /^\d+$/.test(t)) };
    const scored = [];
    for (const row of rows) {
      let score = 0;
      for (const name of row.title) score = Math.max(score, scoreName(name, parts));
      for (const name of row.aliases) score = Math.max(score, scoreName(name, parts) - 6);
      if (!titlesOnly && score < 35) score = Math.max(score, metadataScore(row, query, tokens, distinct));
      if (score) scored.push({ game: row.game, score });
    }
    return scored.sort((a,b) => b.score - a.score ||
      String(a.game.title).localeCompare(String(b.game.title))).map(row => row.game);
  };
}

export function rankGames(games, input, options) {
  return createGameSearch(games, options)(input);
}
