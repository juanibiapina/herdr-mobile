// .zoomable(): pinch from 1× to 8× around the fingers, drag while zoomed,
// double tap between 1× and 2.5× around the tap. All on the UI thread. At 1×
// the drag is off, so a horizontal swipe still reaches the screen around it.
import { type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { ReduceMotion, useAnimatedStyle, useDerivedValue, useSharedValue, withSpring } from "react-native-reanimated";

const MAX = 8;
const DOUBLE_TAP = 2.5;
const SETTLE = { duration: 400, dampingRatio: 1, reduceMotion: ReduceMotion.System };
// How the box lays out its children; the zooming view inside takes them over.
const LAYOUT_KEYS = ["flexDirection", "flexWrap", "alignItems", "justifyContent", "gap", "rowGap", "columnGap"];

function clamp(v: number, s: number, size: number) {
  "worklet";
  const room = ((s - 1) * size) / 2;
  return Math.min(room, Math.max(-room, v));
}

export function Zoomable({ style, children }: { style?: any; children: ReactNode }) {
  const width = useSharedValue(0);
  const height = useSharedValue(0);
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const start = useSharedValue({ scale: 1, x: 0, y: 0, fx: 0, fy: 0 });
  const zoomed = useDerivedValue(() => scale.get() > 1.01);

  const settle = () => {
    "worklet";
    const s = Math.min(MAX, Math.max(1, scale.get()));
    scale.set(withSpring(s, SETTLE));
    x.set(withSpring(clamp(x.get(), s, width.get()), SETTLE));
    y.set(withSpring(clamp(y.get(), s, height.get()), SETTLE));
  };

  const pinch = usePinchGesture({
    onActivate: (e) => {
      "worklet";
      start.set({ scale: scale.get(), x: x.get(), y: y.get(), fx: e.focalX - width.get() / 2, fy: e.focalY - height.get() / 2 });
    },
    onUpdate: (e) => {
      "worklet";
      const s0 = start.get();
      const s = Math.min(MAX * 1.2, Math.max(0.8, s0.scale * e.scale));
      const fx = e.focalX - width.get() / 2;
      const fy = e.focalY - height.get() / 2;
      scale.set(s);
      x.set(fx - (s0.fx - s0.x) * (s / s0.scale));
      y.set(fy - (s0.fy - s0.y) * (s / s0.scale));
    },
    onDeactivate: () => {
      "worklet";
      settle();
    },
  });

  const pan = usePanGesture({
    enabled: zoomed,
    maxPointers: 1,
    onActivate: () => {
      "worklet";
      start.set({ ...start.get(), x: x.get(), y: y.get() });
    },
    onUpdate: (e) => {
      "worklet";
      const s0 = start.get();
      x.set(s0.x + e.translationX);
      y.set(s0.y + e.translationY);
    },
    onDeactivate: (e) => {
      "worklet";
      const s = scale.get();
      x.set(withSpring(clamp(x.get(), s, width.get()), { ...SETTLE, velocity: e.velocityX }));
      y.set(withSpring(clamp(y.get(), s, height.get()), { ...SETTLE, velocity: e.velocityY }));
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (e) => {
      "worklet";
      if (scale.get() > 1.01) {
        scale.set(withSpring(1, SETTLE));
        x.set(withSpring(0, SETTLE));
        y.set(withSpring(0, SETTLE));
        return;
      }
      const s = DOUBLE_TAP;
      const tx = (width.get() / 2 - e.x) * (s - 1);
      const ty = (height.get() / 2 - e.y) * (s - 1);
      scale.set(withSpring(s, SETTLE));
      x.set(withSpring(clamp(tx, s, width.get()), SETTLE));
      y.set(withSpring(clamp(ty, s, height.get()), SETTLE));
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);

  const contentStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }],
  }));

  const layout = Object.fromEntries(LAYOUT_KEYS.filter((k) => style?.[k] !== undefined).map((k) => [k, style[k]]));
  return (
    <GestureDetector gesture={gesture}>
      <View
        style={[style, styles.frame]}
        onLayout={(e) => {
          width.set(e.nativeEvent.layout.width);
          height.set(e.nativeEvent.layout.height);
        }}
      >
        <Animated.View style={[styles.content, layout, contentStyle]}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: "hidden" },
  content: { flex: 1 },
});
