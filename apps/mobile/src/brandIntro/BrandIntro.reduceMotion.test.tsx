import { Dimensions } from "react-native";
import renderer, { act } from "react-test-renderer";
import { BRAND_INTRO_REDUCED_MS } from "./timeline";

const withTimingConfigs: Array<{ reduceMotion?: string } | undefined> = [];
const withDelayReduceMotions: Array<string | undefined> = [];

jest.mock("react-native-reanimated", () => {
  const React = require("react") as typeof import("react");
  const { View: RNView } = require("react-native") as typeof import("react-native");

  const AnimatedView = (props: Record<string, unknown>) =>
    React.createElement(RNView, props);

  const shared = (value: number) => ({ value });

  return {
    __esModule: true,
    default: { View: AnimatedView, call: () => undefined },
    ReduceMotion: {
      System: "system",
      Always: "always",
      Never: "never",
    },
    Easing: {
      ease: (t: number) => t,
      bezier: () => (t: number) => t,
    },
    cancelAnimation: jest.fn(),
    runOnJS:
      (fn: (...args: unknown[]) => unknown) =>
      (...args: unknown[]) =>
        fn(...args),
    useAnimatedStyle: (fn: () => object) => fn(),
    useSharedValue: shared,
    withDelay: (
      _ms: number,
      anim: unknown,
      reduceMotion?: string,
    ) => {
      withDelayReduceMotions.push(reduceMotion);
      return anim;
    },
    withTiming: (
      toValue: number,
      config?: { reduceMotion?: string },
      _callback?: (finished: boolean) => void,
    ) => {
      withTimingConfigs.push(config);
      // Do not invoke callback — exercise the timeout fallback.
      return toValue;
    },
  };
});

// Import after mock so BrandIntro sees the spies above.
import { BrandIntro } from "./BrandIntro";

describe("BrandIntro reduce-motion path", () => {
  beforeEach(() => {
    withTimingConfigs.length = 0;
    withDelayReduceMotions.length = 0;
    jest.useFakeTimers();
    Dimensions.set({
      window: { width: 412, height: 915, scale: 2.625, fontScale: 1 },
      screen: { width: 412, height: 915, scale: 2.625, fontScale: 1 },
    });
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it("uses ReduceMotion.Never and finishes via the timeout fallback", () => {
    const onDone = jest.fn();
    let tree!: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <BrandIntro reduceMotion={true} onDone={onDone} />,
      );
    });

    expect(withTimingConfigs.length).toBeGreaterThanOrEqual(2);
    for (const config of withTimingConfigs) {
      expect(config?.reduceMotion).toBe("never");
    }
    expect(withDelayReduceMotions).toContain("never");

    expect(onDone).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(BRAND_INTRO_REDUCED_MS + 50);
    });
    expect(onDone).toHaveBeenCalledTimes(1);

    act(() => {
      tree.unmount();
    });
  });
});
