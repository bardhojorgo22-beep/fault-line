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

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const holds = v => (Array.isArray(v) ? v.length > 0 : isObject(v) ? Object.keys(v).length > 0 : typeof v === 'string' && v.trim() !== '');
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

/** raw: a tool call's arguments. -> { brief, mended: [names put right], unknown: [names that held something and mean nothing] } */
export function tidyFiling(raw) {
  const mended = [];
  const unknown = [];

  /** One object with its field names put right. A field that is there under its own name is never overwritten. */
  const named = (value, known) => {
    if (!isObject(value)) return value;
    const out = {};
    for (const k of known) if (Object.hasOwn(value, k)) out[k] = value[k];
    for (const [k, v] of Object.entries(value)) {
      if (known.includes(k)) continue;
      const field = meant(k, known);
      if (!holds(v)) continue; // an empty stray field says nothing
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
    const list = isObject(item.citations) ? [item.citations] : item.citations;
    return { ...item, citations: Array.isArray(list) ? list.map(c => named(c, CITATION)) : list };
  };

  const brief = named(isObject(raw) ? raw : {}, TOP);
  for (const section of LISTS) if (Array.isArray(brief[section])) brief[section] = brief[section].map(item => cited(named(item, ITEM)));
  if (isObject(brief.successor)) brief.successor = cited(named(brief.successor, HEIR));
  return { brief, mended, unknown };
}
