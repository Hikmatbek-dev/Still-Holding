import { Config } from "@remotion/cli/config";

Config.setVideoImageFormat("png");
Config.setOverwriteOutput(true);
// Only for machines where Remotion cannot download its own browser.
if (process.env.REEL_BROWSER) {
  Config.setBrowserExecutable(process.env.REEL_BROWSER);
}
