// The example projects in a few plain words, after each project's own description on GitHub, for someone who has never
// heard of them. No DOM here, so that it can be tested by hand.
const KNOWN = {
  'tornadoweb/tornado': ['Tornado', 'runs websites with many visitors'],
  'psf/requests': ['Requests', 'helps programs load web pages'],
  'fastify/fastify': ['Fastify', 'builds fast websites'],
  'pallets/click': ['Click', 'makes tools you run by typing'],
  'pallets/flask': ['Flask', 'a small kit for building websites'],
  'pallets/markupsafe': ['MarkupSafe', 'shows visitors’ text safely on web pages'],
  'pallets/itsdangerous': ['ItsDangerous', 'signs data, so that tampering is noticed'],
};
// The first doubt of an example, for someone who cannot read it: the start of the comment -> what it comes to. Written by
// hand and tied to the words themselves, so that it can never stand over another quote.
const PLAIN = {
  "If we don't join it here, we may get a deadlock": 'Without this step the program may freeze while it is closing, and whoever added the step did not understand why.',
  'XXX: unsure whether this is reasonable behavior': 'A test here fixes how the program must behave, and whoever wrote it was not sure that it is right.',
  'Using `typing_extensions.Buffer` instead of `collections.abc` on Windows for some reason': 'On Windows something this code needs is missing “for some reason”, and the reason was never written down.',
};
export const inPlainWords = quote => { const key = Object.keys(PLAIN).find(k => String(quote ?? '').startsWith(k)); return key ? PLAIN[key] : null; };

/** -> { name, what }: what to call a project, and what it does, or null for one nobody has described here. */
export function project(repo) {
  const [name, what] = KNOWN[repo.toLowerCase()] || [repo.split('/')[1], null];
  return { name, what };
}
