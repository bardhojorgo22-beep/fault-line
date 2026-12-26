// The brief as the model files it is the arguments of a tool call, and the free models do not always keep to the field
// names they were given: a stray mark ("\"how_it_works", "[how_it_works", "\\claim"), "citation" with one object for
// "citations" with a list, "commit" for "sha", "at_regard" for "at_risk". Read by exact name, those claims were never
// seen by the check: a brief lost whole sections while its trace said that nothing was refused. This puts the names right
// before anything is checked, so MORE is checked, and says which names it met. It never changes what a field holds.

const TOP = ['summary', 'at_risk', 'how_it_works', 'questions', 'successor'];
const LISTS = ['at_risk', 'how_it_works', 'questions'];
const ITEM = ['claim', 'question', 'text', 'why', 'citations'];
const HEIR = ['contributor', 'reason', 'citations'];
const CITATION = ['type', 'path', 'quote', 'sha', 'contributor'];
export const MOST = 8; // items read in one section

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const holds = v => (Array.isArray(v) ? v.length > 0 : isObject(v) ? Object.keys(v).length > 0 : typeof v === 'string' && v.trim() !== '');
/** Something that points at a place: evidence, whatever the field around it is called. */
const pointsAt = v => { const list = Array.isArray(v) ? v : [v]; return list.length > 0 && list.every(x => isObject(x) && typeof x.quote === 'string' && (typeof x.path === 'string' || typeof x.sha === 'string')); };
/** The letters of a name, without the marks around them. */
const bare = name => String(name).replace(/^[^A-Za-z]+/, '').replace(/[^A-Za-z]+$/, '').toLowerCase();

/** The known field a misspelt name stands for, or null. Only where one field alone can be meant. */
function meant(name, known) {
  const b = bare(name);
  if (known.includes(b)) return b;
  if (known === TOP && b.startsWith('at_')) return 'at_risk'; // no other section begins that way
  if (known.includes('citations') && b === 'citation') return 'citations';
  if (known === CITATION && b === 'commit') return 'sha';
  return null;
}

/** A string that is JSON for a list or an object, read; anything else as it is. */
function parsed(value) {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) return value;
  try { return JSON.parse(value); } catch { return value; }
}
/** A section is a list of items. Filed as one item, wrapped once more, as JSON in a string or as plain sentences, it still
    holds claims. */
function listed(value, field) {
  value = parsed(value);
  if (typeof value === 'string') value = [value];
  if (isObject(value)) {
    const inner = Object.values(value);
    if (Object.keys(value).some(k => meant(k, ITEM)) || !inner.some(v => typeof v === 'object')) value = holds(value) ? [value] : [];
    else value = inner.flat(); // { "items": [...] } or { "0": {...}, "1": {...} }
  }
  return Array.isArray(value) ? value.map(parsed).map(item => (typeof item === 'string' && item.trim() ? { [field]: item } : item)) : [];
}

/**
 * raw: a tool call's arguments. -> { brief, mended: [names put right], unknown: [names that held something and mean
 * nothing], unread: [{ name, items }] }. unread is what the check will not see: whole lists under an unknown name, and what
 * goes beyond MOST in one section. It must never be lost in silence.
 */
export function tidyFiling(raw) {
  const mended = [];
  const unknown = [];
  const unread = [];

  /** One object with its field names put right. A field that is there under its own name is never overwritten. */
  const named = (value, known) => {
    if (!isObject(value)) return value;
    const out = {};
    for (const k of known) if (Object.hasOwn(value, k)) out[k] = value[k];
    for (const [k, v] of Object.entries(value)) {
      if (known.includes(k)) continue;
      if (!holds(v)) continue; // an empty stray field says nothing
      // {"claim": ..., "claims": [{ path, quote }]}: seen in a real follow-up, whose seven claims were all refused as citing nothing.
      const field = meant(k, known) ?? (known.includes('citations') && pointsAt(v) ? 'citations' : null);
      if (!field) { unknown.push(k); continue; }
      if (field === 'sha' && isObject(v)) { // {"commit": {"sha": ..., "quote": ...}}
        for (const part of ['sha', 'quote']) if (!holds(out[part]) && typeof v[part] === 'string') out[part] = v[part];
      } else if (!holds(out[field])) out[field] = v;
      else if (Array.isArray(out[field]) && Array.isArray(v)) out[field] = [...out[field], ...v];
      else { unknown.push(k); continue; }
      mended.push(k);
    }
    return out;
  };
  const cited = item => {
    if (!isObject(item) || item.citations === undefined) return item;
    const all = parsed(item.citations);
    const list = isObject(all) ? [all] : all;
    return { ...item, citations: Array.isArray(list) ? list.map(c => named(parsed(c), CITATION)) : list };
  };

  raw = parsed(raw);
  if (holds(raw) && !isObject(raw)) unread.push({ name: 'the whole filing', items: Array.isArray(raw) ? raw.length : 1 });
  const brief = named(isObject(raw) ? raw : {}, TOP);
  if (isObject(raw)) for (const name of new Set(unknown)) if (Object.hasOwn(raw, name) && typeof raw[name] === 'object') unread.push({ name, items: Array.isArray(raw[name]) ? raw[name].length : 1 });
  for (const section of LISTS) {
    if (brief[section] === undefined) continue;
    const list = listed(brief[section], section === 'questions' ? 'question' : 'claim').map(item => cited(named(item, ITEM)));
    if (list.length > MOST) unread.push({ name: section, items: list.length - MOST });
    brief[section] = list.slice(0, MOST);
  }
  if (brief.successor !== undefined) brief.successor = parsed(brief.successor);
  if (Array.isArray(brief.successor)) {
    if (brief.successor.length > 1) unread.push({ name: 'successor', items: brief.successor.length - 1 }); // one person is named
    brief.successor = parsed(brief.successor[0]);
  }
  if (typeof brief.successor === 'string') {
    brief.successor = { contributor: /Contributor \d+/.exec(brief.successor)?.[0] ?? null, reason: brief.successor };
  }
  if (isObject(brief.successor)) brief.successor = cited(named(brief.successor, HEIR));
  return { brief, mended, unknown, unread };
}
