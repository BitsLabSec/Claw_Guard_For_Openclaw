import { render } from "preact";
import { App, readBootstrapData } from "./App.js";
import "./styles.css";

const root = document.getElementById("clawguard-root");
if (!root) {
  throw new Error("missing clawguard root");
}

render(<App bootstrap={readBootstrapData(document)} />, root);
