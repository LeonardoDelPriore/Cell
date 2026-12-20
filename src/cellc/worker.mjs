import { parentPort, workerData } from "node:worker_threads";
import { hostMachine } from "./host.mjs";

hostMachine(parentPort, workerData);
