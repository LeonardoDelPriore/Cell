import { connect } from "node:net";
import { hostStream } from "../../src/cellc/host.mjs";

if (process.argv[2]) {
  const stream = connect(Number(process.argv[2]), "127.0.0.1");
  hostStream(stream, { id: "process-2", version: "second" });
}
