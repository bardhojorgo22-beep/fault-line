# Backlog, ranked by what helps win

Sentry challenge (due 28 December 08:59 Tirana) and Checkpoint x Lineage (27 December 13:00). Code freeze 26 December 20:00.

## Now

1. Deploy `/agent`, confirm on the live site: saved runs, one live run, browser span through the tunnel, main pages unchanged.
2. Stress test the deployed endpoint: bad input, huge repository, private repository, limits, phone width.
3. Re-record the saved runs with the final agent version.

## Next

4. Follow-up questions on a finished brief, checked the same way, in the same conversation: makes Sentry
   Conversations a real multi-turn view and gives the page something to do after reading.
5. Show the versions story on the page itself (the before/after table), so a judge sees what the traces changed without
   opening the repository.
6. Accessibility pass on `/agent`: keyboard only, focus after a run, screen reader labels for the trace bars.
7. Find where tokens go (per span) and cut what is wasted; report the number whichever way it goes.

## Later, or needs Joani

8. Confirm traces, Conversations and dashboards in Sentry's interface (needs a sign-in; Joani).
9. Link to `/agent` from the main pages: only after the Checkpoint video is recorded.
10. Sentry alert on `claims_unsupported > 0` or daily-quota errors (changes account settings: Joani decides).
