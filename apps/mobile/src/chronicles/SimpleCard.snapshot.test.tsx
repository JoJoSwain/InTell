import renderer, { act } from "react-test-renderer";
import { SimpleCard } from "./SimpleCard";

jest.mock("react-native-reanimated", () => {
  const React = require("react") as typeof import("react");
  const { View: RNView } = require("react-native") as typeof import("react-native");
  const AnimatedView = (props: Record<string, unknown>) =>
    React.createElement(RNView, props);
  const shared = (value: number) => ({ value });
  return {
    __esModule: true,
    default: { View: AnimatedView },
    Easing: { inOut: () => (t: number) => t, quad: (t: number) => t },
    cancelAnimation: jest.fn(),
    useAnimatedStyle: (fn: () => object) => fn(),
    useSharedValue: shared,
    withRepeat: (v: unknown) => v,
    withSequence: (...args: unknown[]) => args[0],
    withTiming: (toValue: number) => toValue,
  };
});

describe("SimpleCard snapshots", () => {
  for (const width of [80, 110, 360] as const) {
    it(`met at ${width}`, () => {
      let tree: renderer.ReactTestRenderer;
      act(() => {
        tree = renderer.create(
          <SimpleCard width={width} state="met" name="River" reduceMotion />,
        );
      });
      expect(tree!.toJSON()).toMatchSnapshot();
    });

    it(`new at ${width}`, () => {
      let tree: renderer.ReactTestRenderer;
      act(() => {
        tree = renderer.create(
          <SimpleCard width={width} state="new" name="River" reduceMotion />,
        );
      });
      expect(tree!.toJSON()).toMatchSnapshot();
    });
  }
});
