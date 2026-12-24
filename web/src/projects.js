// The example projects in a few plain words, after each project's own description on GitHub, for someone who has never
// heard of them. No DOM here, so that it can be tested by hand.
const KNOWN = {
  'tornadoweb/tornado': ['Tornado', 'runs websites with many visitors at once'],
  'psf/requests': ['Requests', 'lets Python programs load web pages'],
  'fastify/fastify': ['Fastify', 'builds fast websites in JavaScript'],
  'pallets/click': ['Click', 'makes tools you run by typing commands'],
  'pallets/flask': ['Flask', 'a small kit for building websites'],
  'pallets/markupsafe': ['MarkupSafe', 'shows visitors’ text safely on web pages'],
  'pallets/itsdangerous': ['ItsDangerous', 'signs data, so that tampering is noticed'],
};
/** -> { name, what }: what to call a project, and what it does, or null for one nobody has described here. */
export function project(repo) {
  const [name, what] = KNOWN[repo.toLowerCase()] || [repo.split('/')[1], null];
  return { name, what };
}
