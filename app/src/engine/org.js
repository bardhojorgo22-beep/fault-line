// The fictional demo company. Change the name HERE ONLY: every label, notice and seeded issue uses this constant.
export const ORG_NAME = 'Tarnwick Labs';
// Lower-case words a user may type to mean the demo dataset.
export const ORG_ALIASES = [ORG_NAME.toLowerCase(), ORG_NAME.toLowerCase().split(' ')[0]];
// The ONE sentence for a site that also holds seeded demo items. Real data must never be called fictional:
// only the labelled demo items and the simulated people on them are invented.
export const SYN_LABEL_TEXT = 'fault-line-synthetic';
// Short form for the one-line page banner (the full sentence is its tooltip and is in the side panel).
export const SITE_MIXED_SHORT = `Also holds SYNTHETIC demo items (label ${SYN_LABEL_TEXT}): only those and their people are fictional.`;
export const SITE_MIXED_NOTE = `This site's data is real. It also holds SYNTHETIC demo work items (label ${SYN_LABEL_TEXT}) created with "Demo data…": only those items and the simulated people on them are fictional; everyone and everything else is real.`;
