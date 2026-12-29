import { render } from "preact";
import en from "../../locales/en.json";

render(<h1>{en.tagline}</h1>, document.getElementById("app")!);
