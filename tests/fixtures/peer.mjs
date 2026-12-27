import { connect } from "node:net";
import { once } from "node:events";
import { hostStream } from "../../src/cellc/host.mjs";

if (process.argv[2]) {
  const stream = connect(Number(process.argv[2]), "127.0.0.1");
  await once(stream, "connect");
  hostStream(stream, { id: "process-2", version: "second" });
}
