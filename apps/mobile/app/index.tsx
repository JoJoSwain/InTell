import { useEffect, useState } from "react";
import { Redirect } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { HomeScreen } from "../src/map/HomeScreen";
import { isWelcomeDone } from "../src/onboarding/firstRun";
import { dataLayer } from "../src/runtime/dataLayer";

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/**
 * First-run gate (M5d): welcome once → home (explainer lives on HomeScreen).
 */
export default function Home() {
  const [gate, setGate] = useState<"loading" | "welcome" | "home">("loading");

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const { db } = await dataLayer();
        const done = await isWelcomeDone(db);
        if (!alive) return;
        setGate(done ? "home" : "welcome");
      } catch {
        if (alive) setGate("home");
      } finally {
        await SplashScreen.hideAsync().catch(() => undefined);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (gate === "loading") return null;
  if (gate === "welcome") return <Redirect href="/welcome" />;
  return <HomeScreen />;
}
