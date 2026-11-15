import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/noto-sans-sc";
import "@fontsource-variable/jetbrains-mono";
import "./index.css";
import { registerShareCardRenderer, drawShareCard } from "./api/share";
import App from "./App";

// M9 的正式实现来自 feature/report；他们合入后在这里换掉参数即可。
registerShareCardRenderer(drawShareCard);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
