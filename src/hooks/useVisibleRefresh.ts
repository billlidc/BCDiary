import { useEffect, useEffectEvent } from "react";

export function useVisibleRefresh(refresh: () => void, intervalMs = 30_000) {
  const refreshVisible = useEffectEvent(() => {
    if (document.visibilityState === "visible") refresh();
  });

  useEffect(() => {
    function onRefresh() { refreshVisible(); }
    const timer = window.setInterval(onRefresh, intervalMs);
    window.addEventListener("focus", onRefresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onRefresh);
    };
  }, [intervalMs]);
}
