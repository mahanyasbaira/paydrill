import "@fontsource-variable/hanken-grotesk/wght.css";
import "@fontsource/ibarra-real-nova/400-italic.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../src/styles.css";
import { JudgePage } from "./judge-page.tsx";
import "./judge.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <JudgePage />
  </StrictMode>,
);
