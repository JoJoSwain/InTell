import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** Latest known reduce-motion flag (updated by hooks + listeners). */
let reduceMotionCached = false;

export function getReduceMotionCached(): boolean {
  return reduceMotionCached;
}

export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (alive) {
        reduceMotionCached = value;
        setReduce(value);
      }
    });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      reduceMotionCached = value;
      setReduce(value);
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}
