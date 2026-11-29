import { Redirect } from "expo-router";

/** Embark is on-map (M5c) — no separate surface. */
export default function EmbarkRedirect() {
  return <Redirect href="/" />;
}
