import { wrap, settingsHandler } from "../lib/app.js";
import { deps } from "../lib/deps.js";

export default wrap(settingsHandler, deps);
