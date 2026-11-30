import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import "./index.css";
import App from "./App";
import { AppProvider, applyTheme } from "./lib/store";
import { ReminderPopup } from "./views/ReminderPopup";
import { Buddy } from "./views/Buddy";

applyTheme("system");

// Block the webview's default context menu and reload shortcuts outside text fields.
window.addEventListener("contextmenu", (e) => {
  const t = e.target as HTMLElement;
  if (!t.closest("input, textarea, .selectable, .prose-notes")) e.preventDefault();
});

const label = getCurrentWindow().label;
if (label === "buddy") document.documentElement.classList.add("transparent-window");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {label === "reminder" ? (
      <ReminderPopup />
    ) : label === "buddy" ? (
      <Buddy />
    ) : (
      <AppProvider>
        <App />
      </AppProvider>
    )}
  </StrictMode>,
);
