# Version 45: can the second reader tell when a question has the code the wrong way round?

Written before any request was sent, 24 December at 13:31 Tirana. To be run after the comparisons of versions 43 and 44 on 25
December, so that it takes no quota from them. About 16 requests to `gemini-3.1-flash-lite`, one pass.

- **135 real questions** from finished briefs of saved runs (none from held-out repositories). One is known to be the wrong way
  round: tornado's "Why does SelectorThread.close cause a deadlock…", where the comment fears a deadlock if the thread is *not*
  joined. The others have not been judged. Each one the reader flags will be read by hand against its quotes.
- **24 made ones** (`made` in `eval/question-set.json`), turned round by hand for this test. No run asked them.

**It is worth having if** it flags tornado's question, at least 17 of the 24 made ones, and at most 4 real questions that
turn out to be fine (3%). Otherwise version 45 is dropped. The person who judges the flagged ones is Claude, who also wrote
the made ones: say so wherever the numbers are used.
