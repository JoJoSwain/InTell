import { Dimensions, Image, StyleSheet } from "react-native";
import renderer, { act } from "react-test-renderer";
import { BrandIntro } from "./BrandIntro";
import { logoBoxLayout, startDotEndsAtS } from "./timeline";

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
    withDelay: (_ms: number, anim: unknown) => anim,
    withTiming: (
      toValue: number,
      _config?: unknown,
      callback?: (finished: boolean) => void,
    ) => {
      if (callback) callback(true);
      return toValue;
    },
  };
});

describe("BrandIntro logo Image sizing", () => {
  const screenW = 412;
  const screenH = 915;
  const box = logoBoxLayout(screenW, screenH);

  beforeEach(() => {
    jest.useFakeTimers();
    Dimensions.set({
      window: {
        width: screenW,
        height: screenH,
        scale: 2.625,
        fontScale: 1,
      },
      screen: {
        width: screenW,
        height: screenH,
        scale: 2.625,
        fontScale: 1,
      },
    });
  });

  afterEach(() => {
    act(() => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
  });

  function assertLogoImagesSized(tree: renderer.ReactTestRenderer): void {
    const images = tree.root.findAllByType(Image);
    expect(images.length).toBeGreaterThan(0);
    for (const img of images) {
      const flat = StyleSheet.flatten(img.props.style);
      expect(flat.width).toBe(box.width);
      expect(flat.height).toBe(box.height);
    }
  }

  it("sizes every Image to the logo box (full motion)", () => {
    let tree!: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <BrandIntro reduceMotion={false} onDone={() => undefined} />,
      );
    });
    // Bursts (and their logo Images) mount only after the start-dot finishes.
    act(() => {
      jest.advanceTimersByTime(Math.round(startDotEndsAtS() * 1000));
    });
    assertLogoImagesSized(tree);
    act(() => {
      tree.unmount();
    });
  });

  it("sizes every Image to the logo box (reduce motion)", () => {
    let tree!: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <BrandIntro reduceMotion={true} onDone={() => undefined} />,
      );
    });
    assertLogoImagesSized(tree);
    act(() => {
      tree.unmount();
    });
  });
});
