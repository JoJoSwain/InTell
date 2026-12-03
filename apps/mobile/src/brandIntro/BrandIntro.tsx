/**
 * Replaceplace brand intro (M5e) — positive/negative swap.
 * Timings match docs/design/brand-intro-reference.html.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ImageSourcePropType,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { markBrandIntroPlayedThisProcess } from "./coldStart";
import {
  BRAND_INTRO_MS,
  BRAND_INTRO_REDUCED_MS,
  DEEP_BLUE,
  EASE_BURST,
  EASE_DOT,
  EASE_POP,
  REDUCED,
  REVEAL_FINAL_RADIUS,
  RING_FINAL_DIAMETER,
  SKIP_FADE_S,
  TIMELINE,
  burstDiameter,
  logoBoxLayout,
  startDotEndsAtS,
} from "./timeline";

const blueShape = require("../../assets/brand-intro/blue-shape.png") as ImageSourcePropType;
const letters = require("../../assets/brand-intro/letters.png") as ImageSourcePropType;
const lettersNodot = require("../../assets/brand-intro/letters-nodot2.png") as ImageSourcePropType;

export type BrandIntroProps = {
  reduceMotion: boolean;
  onDone: () => void;
};

function bezier(c: readonly [number, number, number, number]) {
  return Easing.bezier(c[0], c[1], c[2], c[3]);
}

/**
 * Growing circular window. Child is full-screen content offset so it stays
 * fixed on screen while the window expands from (originX, originY).
 * startDiameter: floor size once progress > 0 (full start-dot); never grow from ~0.
 */
function CircleReveal({
  originX,
  originY,
  screenW,
  screenH,
  startDiameter,
  progress,
  children,
}: {
  originX: number;
  originY: number;
  screenW: number;
  screenH: number;
  startDiameter: number;
  progress: SharedValue<number>;
  children: ReactNode;
}) {
  const finalDiameter = REVEAL_FINAL_RADIUS * 2;
  // Grow via width/height + matching corner radii — never transform:scale.
  const windowStyle = useAnimatedStyle(() => {
    const diameter = burstDiameter(
      progress.value,
      startDiameter,
      finalDiameter,
    );
    if (diameter <= 0) {
      return {
        position: "absolute" as const,
        width: 0,
        height: 0,
        opacity: 0,
        overflow: "hidden" as const,
      };
    }
    const r = diameter / 2;
    return {
      position: "absolute" as const,
      left: originX - r,
      top: originY - r,
      width: diameter,
      height: diameter,
      borderRadius: r,
      borderTopLeftRadius: r,
      borderTopRightRadius: r,
      borderBottomLeftRadius: r,
      borderBottomRightRadius: r,
      overflow: "hidden" as const,
      opacity: 1,
    };
  });
  const innerStyle = useAnimatedStyle(() => {
    const diameter = burstDiameter(
      progress.value,
      startDiameter,
      finalDiameter,
    );
    if (diameter <= 0) {
      return { position: "absolute" as const, width: 0, height: 0 };
    }
    const r = diameter / 2;
    return {
      position: "absolute" as const,
      left: -(originX - r),
      top: -(originY - r),
      width: screenW,
      height: screenH,
    };
  });
  return (
    <Animated.View style={windowStyle} collapsable={false}>
      <Animated.View style={innerStyle} collapsable={false}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

function EchoRing({
  originX,
  originY,
  color,
  startDiameter,
  progress,
}: {
  originX: number;
  originY: number;
  color: string;
  startDiameter: number;
  progress: SharedValue<number>;
}) {
  // Size via width/height (same as CircleReveal) — no transform:scale.
  const style = useAnimatedStyle(() => {
    const d = burstDiameter(
      progress.value,
      startDiameter,
      RING_FINAL_DIAMETER,
    );
    if (d <= 0) {
      return {
        position: "absolute" as const,
        width: 0,
        height: 0,
        opacity: 0,
      };
    }
    const r = d / 2;
    return {
      position: "absolute" as const,
      left: originX - r,
      top: originY - r,
      width: d,
      height: d,
      borderRadius: r,
      borderTopLeftRadius: r,
      borderTopRightRadius: r,
      borderBottomLeftRadius: r,
      borderBottomRightRadius: r,
      borderWidth: 3,
      borderColor: color,
      opacity: 0.9 * (1 - progress.value),
    };
  });
  return <Animated.View style={style} pointerEvents="none" />;
}

function LogoStack({
  box,
  shapeTint,
  lettersSource,
  lettersTint,
  pop,
}: {
  box: ReturnType<typeof logoBoxLayout>;
  shapeTint: string;
  lettersSource: ImageSourcePropType;
  lettersTint: string;
  pop: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const t = pop.value;
    const scale = 0.86 + 0.14 * t;
    const rotate = `${-2 + 2 * t}deg`;
    return {
      transform: [{ scale }, { rotate }],
    };
  });
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left: box.left,
          top: box.top,
          width: box.width,
          height: box.height,
        },
        style,
      ]}
    >
      <Image
        source={blueShape}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: box.width,
          height: box.height,
          tintColor: shapeTint,
        }}
        resizeMode="stretch"
        accessibilityIgnoresInvertColors
      />
      <Image
        source={lettersSource}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: box.width,
          height: box.height,
          tintColor: lettersTint,
        }}
        resizeMode="stretch"
        accessibilityIgnoresInvertColors
      />
    </Animated.View>
  );
}

function ReducedLogo({ box }: { box: ReturnType<typeof logoBoxLayout> }) {
  return (
    <View
      style={{
        position: "absolute",
        left: box.left,
        top: box.top,
        width: box.width,
        height: box.height,
      }}
    >
      <Image
        source={blueShape}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: box.width,
          height: box.height,
          tintColor: DEEP_BLUE,
        }}
        resizeMode="stretch"
        accessibilityIgnoresInvertColors
      />
      <Image
        source={letters}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: box.width,
          height: box.height,
          tintColor: "#FFFFFF",
        }}
        resizeMode="stretch"
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}

export function BrandIntro({ reduceMotion, onDone }: BrandIntroProps) {
  const { width: screenW, height: screenH } = useWindowDimensions();
  const box = logoBoxLayout(screenW, screenH);
  const [skipped, setSkipped] = useState(false);
  /** Guard (a): mount bursts only after the start-dot finishes growing. */
  const [burstsReady, setBurstsReady] = useState(false);
  const finishedRef = useRef(false);

  const stageOpacity = useSharedValue(1);
  const startDot = useSharedValue(0);
  const ring1 = useSharedValue(0);
  const negReveal = useSharedValue(0);
  const negPop = useSharedValue(0);
  const ring2 = useSharedValue(0);
  const posReveal = useSharedValue(0);
  const posPop = useSharedValue(0);
  const reducedOpacity = useSharedValue(0);

  const finishOnce = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onDone();
  };

  useEffect(() => {
    markBrandIntroPlayedThisProcess();
  }, []);

  useEffect(() => {
    // Guard (a): do not mount CircleReveal/EchoRing while the start-dot grows.
    // Timeline: startDot ends at 0.50s; ring1 0.57s; negativeReveal 0.65s.
    if (reduceMotion || skipped) return;
    const delayMs = Math.round(startDotEndsAtS() * 1000);
    const id = setTimeout(() => setBurstsReady(true), delayMs);
    return () => clearTimeout(id);
  }, [reduceMotion, skipped]);

  useEffect(() => {
    if (skipped) {
      cancelAnimation(stageOpacity);
      stageOpacity.value = withTiming(
        0,
        {
          duration: SKIP_FADE_S * 1000,
          easing: Easing.ease,
          // Skip must still animate when OS "Remove animations" is on.
          reduceMotion: ReduceMotion.Never,
        },
        (finished) => {
          if (finished) runOnJS(finishOnce)();
        },
      );
      return;
    }

    if (reduceMotion) {
      // Our authored reduced path (~2.6 s). Never let System reduce-motion
      // collapse withTiming/withDelay to instant jumps.
      reducedOpacity.value = withTiming(1, {
        duration: REDUCED.fadeIn.duration * 1000,
        easing: Easing.ease,
        reduceMotion: ReduceMotion.Never,
      });
      stageOpacity.value = withDelay(
        REDUCED.fadeOut.at * 1000,
        withTiming(
          0,
          {
            duration: REDUCED.fadeOut.duration * 1000,
            easing: Easing.ease,
            reduceMotion: ReduceMotion.Never,
          },
          (finished) => {
            if (finished) runOnJS(finishOnce)();
          },
        ),
        ReduceMotion.Never,
      );
      const fallback = setTimeout(finishOnce, BRAND_INTRO_REDUCED_MS + 50);
      return () => clearTimeout(fallback);
    }

    const ms = (s: number) => s * 1000;
    startDot.value = withDelay(
      ms(TIMELINE.startDot.at),
      withTiming(1, {
        duration: ms(TIMELINE.startDot.duration),
        easing: bezier(EASE_DOT),
      }),
    );
    ring1.value = withDelay(
      ms(TIMELINE.ring1.at),
      withTiming(1, {
        duration: ms(TIMELINE.ring1.duration),
        easing: bezier(EASE_BURST),
      }),
    );
    negReveal.value = withDelay(
      ms(TIMELINE.negativeReveal.at),
      withTiming(1, {
        duration: ms(TIMELINE.negativeReveal.duration),
        easing: bezier(EASE_BURST),
      }),
    );
    negPop.value = withDelay(
      ms(TIMELINE.negativePop.at),
      withTiming(1, {
        duration: ms(TIMELINE.negativePop.duration),
        easing: bezier(EASE_POP),
      }),
    );
    ring2.value = withDelay(
      ms(TIMELINE.ring2.at),
      withTiming(1, {
        duration: ms(TIMELINE.ring2.duration),
        easing: bezier(EASE_BURST),
      }),
    );
    posReveal.value = withDelay(
      ms(TIMELINE.positiveReveal.at),
      withTiming(1, {
        duration: ms(TIMELINE.positiveReveal.duration),
        easing: bezier(EASE_BURST),
      }),
    );
    posPop.value = withDelay(
      ms(TIMELINE.positivePop.at),
      withTiming(1, {
        duration: ms(TIMELINE.positivePop.duration),
        easing: bezier(EASE_POP),
      }),
    );
    stageOpacity.value = withDelay(
      ms(TIMELINE.fadeOut.at),
      withTiming(
        0,
        {
          duration: ms(TIMELINE.fadeOut.duration),
          easing: Easing.ease,
        },
        (finished) => {
          if (finished) runOnJS(finishOnce)();
        },
      ),
    );
    const fallback = setTimeout(finishOnce, BRAND_INTRO_MS + 50);
    return () => clearTimeout(fallback);
    // Shared values are stable; finishOnce closes over onDone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduceMotion, skipped]);

  const stageStyle = useAnimatedStyle(() => ({
    opacity: stageOpacity.value,
  }));
  // Animate width/height — never transform:scale on a borderRadius View
  // (Android turns that into a raindrop / sharp corner).
  const startDotStyle = useAnimatedStyle(() => {
    const d = Math.max(0.01, startDot.value * box.dotDiameter);
    const r = d / 2;
    return {
      position: "absolute" as const,
      left: box.dot1.x - r,
      top: box.dot1.y - r,
      width: d,
      height: d,
      borderRadius: r,
      borderTopLeftRadius: r,
      borderTopRightRadius: r,
      borderBottomLeftRadius: r,
      borderBottomRightRadius: r,
      backgroundColor: DEEP_BLUE,
    };
  });
  const reducedStyle = useAnimatedStyle(() => ({
    opacity: reducedOpacity.value,
  }));

  return (
    <Animated.View
      style={[styles.stage, stageStyle]}
      accessibilityLabel="Replaceplace"
      accessibilityRole="image"
    >
      {reduceMotion ? (
        <Animated.View
          style={[StyleSheet.absoluteFill, reducedStyle]}
          pointerEvents="none"
        >
          <View
            style={[StyleSheet.absoluteFill, { backgroundColor: "#FFFFFF" }]}
          />
          <ReducedLogo box={box} />
        </Animated.View>
      ) : (
        <>
          <Animated.View pointerEvents="none" style={startDotStyle} />

          {burstsReady ? (
            <>
              <CircleReveal
                originX={box.dot1.x}
                originY={box.dot1.y}
                screenW={screenW}
                screenH={screenH}
                startDiameter={box.dotDiameter}
                progress={negReveal}
              >
                <View
                  style={[
                    StyleSheet.absoluteFill,
                    { backgroundColor: DEEP_BLUE },
                  ]}
                >
                  <LogoStack
                    box={box}
                    shapeTint="#FFFFFF"
                    lettersSource={lettersNodot}
                    lettersTint={DEEP_BLUE}
                    pop={negPop}
                  />
                </View>
              </CircleReveal>

              <EchoRing
                originX={box.dot1.x}
                originY={box.dot1.y}
                color={DEEP_BLUE}
                startDiameter={box.dotDiameter}
                progress={ring1}
              />

              <CircleReveal
                originX={box.dot2.x}
                originY={box.dot2.y}
                screenW={screenW}
                screenH={screenH}
                startDiameter={box.dotDiameter}
                progress={posReveal}
              >
                <View
                  style={[
                    StyleSheet.absoluteFill,
                    { backgroundColor: "#FFFFFF" },
                  ]}
                >
                  <LogoStack
                    box={box}
                    shapeTint={DEEP_BLUE}
                    lettersSource={letters}
                    lettersTint="#FFFFFF"
                    pop={posPop}
                  />
                </View>
              </CircleReveal>

              <EchoRing
                originX={box.dot2.x}
                originY={box.dot2.y}
                color="#FFFFFF"
                startDiameter={box.dotDiameter}
                progress={ring2}
              />
            </>
          ) : null}
        </>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Skip"
        onPress={() => setSkipped(true)}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stage: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#FFFFFF",
    zIndex: 100,
  },
});
