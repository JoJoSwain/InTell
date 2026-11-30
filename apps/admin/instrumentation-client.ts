import * as Sentry from "@sentry/nextjs";
import { clientSentryDsn, shouldInitSentry } from "./src/lib/sentry/dsn";
import { sentryInitOptions } from "./src/lib/sentry/options";

const dsn = clientSentryDsn();
if (shouldInitSentry(dsn) && dsn) {
  Sentry.init(sentryInitOptions(dsn));
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
