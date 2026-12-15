import { wrap, thread } from "../lib/app.js";
import { deps } from "../lib/deps.js";

export default wrap(thread, deps);
