import { useCallback, useEffect, useState } from "react";
import { parseRoute, type Route } from "../lib/route.ts";

const currentRoute = () => parseRoute(window.location.pathname, window.location.search);

export function useRoute(): [Route, (path: string) => void] {
  const [route, setRoute] = useState(currentRoute);

  useEffect(() => {
    const update = () => setRoute(currentRoute());
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);

  const navigate = useCallback((path: string) => {
    window.history.pushState(null, "", path);
    setRoute(currentRoute());
    window.scrollTo(0, 0);
  }, []);

  return [route, navigate];
}
