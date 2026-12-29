import "@fontsource-variable/hanken-grotesk/wght.css";
import "@fontsource/ibarra-real-nova/400-italic.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app.tsx";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
