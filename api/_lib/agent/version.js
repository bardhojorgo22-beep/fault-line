// A label for the agent's behaviour, sent to Sentry as the release, so runs before and after a change can be told apart.
export const VERSION = 'v42';

// The server and the tunnel send these two, so a filter on either holds for the whole trace. 'production' is meant to be
// the live site and nothing else: Vercel sets VERCEL_ENV there, and the scripts here name their own environment.
export const sentryEnvironment = (env = process.env) => env.FAULT_LINE_ENVIRONMENT || env.VERCEL_ENV || 'development';
export const sentryRelease = (env = process.env) => env.FAULT_LINE_RELEASE || `fault-line-agent@${VERSION}`;
