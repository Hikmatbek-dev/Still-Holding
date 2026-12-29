import { hydrate } from "preact";
import type { Boot } from "../shared/boot";
import { setApiOrigin } from "./client";
import { App } from "./components/App";
import "./style.css";

const boot = JSON.parse(document.getElementById("boot")!.textContent!) as Boot;
setApiOrigin(boot.apiOrigin);
hydrate(<App boot={boot} />, document.getElementById("app")!);
