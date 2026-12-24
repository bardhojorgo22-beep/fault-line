// The lines of a live run, as /api/agent sends them: one JSON object per line. No DOM here, so that it can be tested by hand.
import { ApiError } from './api.js';

// The server says what it is doing before every call and every wait, and none of them lasts this long. A connection that is
// silent for longer is gone, though nothing says so: a phone that changed networks would wait for ever.
const QUIET = 100_000;

/**
 * Reads the answer of one request to the agent. on(message): each line but the last word.
 * -> the finished run. Once its line is here it is kept, whatever the connection does afterwards: the server still has
 * its traces to send, and a phone that loses its signal in those seconds would otherwise lose the note.
 */
export async function readRun(response, on = () => {}, quiet = QUIET) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let run = null;
  let failure = null;
  const take = line => {
    if (!line.trim()) return;
    let message;
    try { message = JSON.parse(line); } catch { return; } // half a line: the connection was cut, which is said below
    if (message.type === 'result') run = message.run;
    else if (message.type === 'error') failure = new ApiError(message.code, `${message.message}${message.traceId ? ` (Sentry trace ${message.traceId})` : ''}`);
    else on(message);
  };
  for (;;) {
    let chunk; let timer;
    const silence = new Promise(resolve => { timer = setTimeout(resolve, quiet, null); });
    try { chunk = await Promise.race([reader.read(), silence]); } catch {
      if (run || failure) break; // the answer is already here
      throw new ApiError('network', 'The connection broke before the note was finished. Check your connection and try again.');
    } finally { clearTimeout(timer); }
    if (!chunk) {
      reader.cancel().catch(() => {});
      if (run || failure) break;
      throw new ApiError('silent', 'Nothing has arrived for a while, so the connection was probably lost. Check it and try again.');
    }
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) { take(buffer.slice(0, nl)); buffer = buffer.slice(nl + 1); }
  }
  take(buffer + decoder.decode());
  if (run) return run;
  throw failure || new ApiError('server', 'The connection closed before the note arrived. Try again, or read one of the examples.');
}
