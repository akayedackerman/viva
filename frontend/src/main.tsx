import "@fontsource/barlow/latin-600.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";
import "./pages.css";
import "./test.css";

createRoot(document.getElementById("root")!).render(<App />);
