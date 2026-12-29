import { hydrate } from "preact";
import type { Boot } from "../shared/boot";
import { App } from "./components/App";
import "./style.css";

const boot = JSON.parse(document.getElementById("boot")!.textContent!) as Boot;
hydrate(<App boot={boot} />, document.getElementById("app")!);
