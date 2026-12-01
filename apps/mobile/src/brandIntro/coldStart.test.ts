import {
  markBrandIntroPlayedThisProcess,
  resetBrandIntroColdStartForTests,
  shouldPlayBrandIntroThisProcess,
} from "./coldStart";

afterEach(() => {
  resetBrandIntroColdStartForTests();
});

describe("brand intro cold start", () => {
  it("plays once per process; mount marks it done", () => {
    expect(shouldPlayBrandIntroThisProcess()).toBe(true);
    markBrandIntroPlayedThisProcess();
    expect(shouldPlayBrandIntroThisProcess()).toBe(false);
    markBrandIntroPlayedThisProcess();
    expect(shouldPlayBrandIntroThisProcess()).toBe(false);
  });
});
