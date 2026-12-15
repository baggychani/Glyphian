import { createRoot } from "react-dom/client";
import "pretendard/dist/web/variable/pretendardvariable.css";
import "@fontsource-variable/noto-sans-sinhala";
import "./index.css";
import "./studio.css";
import "./writing.css";
import App from "./App";
import { setup } from "./data/scripts";
import "./author.css";
const root = createRoot(document.getElementById("root")!);
setup()
  .then((initial) => root.render(<App initial={initial} />))
  .catch((err) => root.render(<p role="alert">{String(err)}</p>));
