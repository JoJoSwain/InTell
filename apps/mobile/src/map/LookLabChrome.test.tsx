import React from "react";
import { Text, View } from "react-native";
import renderer, { act } from "react-test-renderer";
import { DEFAULT_LOOK_LAB, parseLookLabParams } from "../ui/lookLab";
import {
  BottomNav,
  GroveChipGate,
  LookLabLogo,
  shouldRenderDevWordmark,
} from "./LookLabChrome";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

const labAll = parseLookLabParams({
  base: "beige",
  spheres: "bold",
  nav: "icons",
  chip: "off",
  logo: "replaceplace",
});

describe("LookLabChrome switches", () => {
  it("shows Replaceplace logo when logo=replaceplace", () => {
    let tree: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(<LookLabLogo lab={labAll} theme="day" top={12} />);
    });
    expect(tree!.root.findByProps({ testID: "look-lab-logo-replaceplace" })).toBeTruthy();
    expect(shouldRenderDevWordmark(labAll)).toBe(false);
  });

  it("keeps the default wordmark path when logo=intell", () => {
    let tree: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <LookLabLogo lab={DEFAULT_LOOK_LAB} theme="day" top={12} />,
      );
    });
    expect(() => tree!.root.findByProps({ testID: "look-lab-logo-replaceplace" })).toThrow();
    expect(shouldRenderDevWordmark(DEFAULT_LOOK_LAB)).toBe(Boolean(__DEV__));
  });

  it("hides the grove chip when chip=off", () => {
    let tree: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <GroveChipGate lab={labAll} inside>
          <Text testID="chip-child">Grove</Text>
        </GroveChipGate>,
      );
    });
    expect(() => tree!.root.findByProps({ testID: "chip-child" })).toThrow();
  });

  it("shows the grove chip when chip=on and inside", () => {
    let tree: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <GroveChipGate lab={DEFAULT_LOOK_LAB} inside>
          <Text testID="chip-child">Grove</Text>
        </GroveChipGate>,
      );
    });
    expect(tree!.root.findByProps({ testID: "chip-child" })).toBeTruthy();
  });

  it("renders icon circles when nav=icons", () => {
    let tree: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <BottomNav
          lab={labAll}
          theme="day"
          onEmbark={() => undefined}
          pills={<View testID="pills" />}
        />,
      );
    });
    expect(tree!.root.findByProps({ testID: "look-lab-nav-icons" })).toBeTruthy();
    expect(tree!.root.findByProps({ testID: "look-lab-nav-chronicle" })).toBeTruthy();
    expect(tree!.root.findByProps({ testID: "look-lab-nav-embark" })).toBeTruthy();
    expect(tree!.root.findByProps({ testID: "look-lab-nav-journal" })).toBeTruthy();
    expect(() => tree!.root.findByProps({ testID: "pills" })).toThrow();
  });

  it("renders default pills when nav=default", () => {
    let tree: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <BottomNav
          lab={DEFAULT_LOOK_LAB}
          theme="night"
          onEmbark={() => undefined}
          pills={<View testID="pills" />}
        />,
      );
    });
    expect(tree!.root.findByProps({ testID: "pills" })).toBeTruthy();
    expect(() => tree!.root.findByProps({ testID: "look-lab-nav-icons" })).toThrow();
  });
});
