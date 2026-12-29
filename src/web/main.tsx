import { hydrate } from "preact";
import type { Boot } from "../shared/boot";
import { countVisit, setApiOrigin } from "./client";
import { App } from "./components/App";
import "./style.css";

const boot = JSON.parse(document.getElementById("boot")!.textContent!) as Boot;
setApiOrigin(boot.apiOrigin);
hydrate(<App boot={boot} />, document.getElementById("app")!);
if (!boot.static && boot.page !== "embed" && boot.page !== "admin") countVisit();
