import * as Sentry from "@sentry/nextjs";
import { serverSentryDsn, shouldInitSentry } from "./src/lib/sentry/dsn";
import { sentryInitOptions } from "./src/lib/sentry/options";

const dsn = serverSentryDsn();
if (shouldInitSentry(dsn) && dsn) {
  Sentry.init(sentryInitOptions(dsn));
}
