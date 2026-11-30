import { useEffect, useState } from "react";
import { Redirect } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { BrandIntro } from "../src/brandIntro/BrandIntro";
import {
  shouldPlayBrandIntroThisProcess,
} from "../src/brandIntro/coldStart";
import { afterBrandIntro, type LaunchGate } from "../src/brandIntro/launchGate";
import { HomeScreen } from "../src/map/HomeScreen";
import { isWelcomeDone } from "../src/onboarding/firstRun";
import { dataLayer } from "../src/runtime/dataLayer";
import { useReduceMotion } from "../src/ui/reduceMotion";

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

type Gate = "loading" | LaunchGate;

/**
 * Launch gate (M5e): splash → brand intro (cold start) → welcome | home.
 */
export default function Home() {
  const reduceMotion = useReduceMotion();
  const [gate, setGate] = useState<Gate>("loading");
  const [welcomeDone, setWelcomeDone] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      let done = false;
      try {
        const { db } = await dataLayer();
        done = await isWelcomeDone(db);
      } catch {
        done = true;
      }
      if (!alive) return;
      setWelcomeDone(done);
      const playBrand = shouldPlayBrandIntroThisProcess();
      setGate(playBrand ? "brand" : afterBrandIntro(done));
      await SplashScreen.hideAsync().catch(() => undefined);
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (gate === "loading") return null;

  if (gate === "brand") {
    return (
      <BrandIntro
        reduceMotion={reduceMotion}
        onDone={() => setGate(afterBrandIntro(welcomeDone))}
      />
    );
  }

  if (gate === "welcome") return <Redirect href="/welcome" />;
  return <HomeScreen />;
}
