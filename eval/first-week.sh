#!/usr/bin/env bash
# Before and after, on a few DEVELOPMENT repositories: agent v41 (feat/substance) against this checkout. Real model
# calls on the free tier. From the repository root:
#
#   set -a; . ~/.config/fault-line/agent.env; set +a
#   bash eval/first-week.sh
#
# Both sides go through eval/run.mjs, taking turns repository by repository. Finished runs are skipped, so it can be
# stopped and started again. At the end it prints eval/first-week.mjs's table.
#   REPOS="owner/repo ..."   RUNS=2   BEFORE=checkout of the old code (made here if it is not there)
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"; [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" >/dev/null 2>&1
set -u
after="$(cd "$(dirname "$0")/.." && pwd)"
before="${BEFORE:-$(dirname "$after")/firstweek-before}"
base=53e2902 # feat/substance with agent v41
repos="${REPOS:-pallets/click expressjs/express spf13/cobra google/gson}" # the first four of the development set
runs="${RUNS:-2}"
[ -n "${GEMINI_API_KEY:-}" ] || { echo "GEMINI_API_KEY is not set: load it first (see eval/README.md)." >&2; exit 1; }
[ -d "$before" ] || git -C "$after" worktree add --detach "$before" "$base" || exit 1
for tree in "$before" "$after"; do npm --prefix "$tree/api" ci --silent || exit 1; done

stopped=0
for repo in $repos; do
  for tree in "$before" "$after"; do
    (cd "$tree" && node eval/run.mjs --sets development --only "$repo" --runs "$runs" --max-writer $((16 * runs))) || { stopped=$?; break 2; }
    sleep 60 # each checkout paces itself by its own ledger: let the minute pass before the other one starts
  done
done

version() { node -e "import('$1/api/_lib/agent/version.js').then(m => console.log(m.VERSION))"; }
old="$(version "$before")"
node "$after/eval/first-week.mjs" "$old=$before/eval/results/$old" "$(version "$after")" || exit 1
[ "$stopped" = 0 ] || echo "Stopped early (see above): run it again to make the missing runs." >&2
exit "$stopped"
