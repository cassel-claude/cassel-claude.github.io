import { wrap, login } from "../lib/app.js";
import { deps } from "../lib/deps.js";

export default wrap(login, deps);
