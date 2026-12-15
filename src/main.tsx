import { createRoot } from "react-dom/client";
import "pretendard/dist/web/variable/pretendardvariable.css";
import "@fontsource-variable/noto-sans-sinhala";
import "./index.css";
import "./studio.css";
import App from "./App";
createRoot(document.getElementById("root")!).render(<App />);
