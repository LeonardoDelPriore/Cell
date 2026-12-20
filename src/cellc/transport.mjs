import { EventEmitter } from "node:events";
import { StringDecoder } from "node:string_decoder";

// One JSON frame per line. Parse only on complete frames, including when a
// multibyte symbol spans packets. Both peers must already trust one another.
export function streamPort(stream) {
  const port = new EventEmitter();
  const decoder = new StringDecoder("utf8");
  const limit = 8 * 1024 * 1024;
  let buffer = "";
  port.postMessage = value => {
    const frame = JSON.stringify(value);
    if (frame.length > limit || stream.destroyed) throw new Error("Frame bridge non inviabile");
    stream.write(frame + "\n");
  };
  port.close = () => stream.destroy();
  stream.once("close", () => port.emit("close"));
  stream.once("error", error => port.emit("error", error));
  stream.on("data", chunk => {
    buffer += decoder.write(chunk);
    let end;
    while ((end = buffer.indexOf("\n")) !== -1) {
      if (end > limit) return stream.destroy(new Error("Frame bridge troppo grande"));
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      let message;
      try { message = JSON.parse(frame); }
      catch { return stream.destroy(new Error("Frame bridge non valido")); }
      if (!Number.isSafeInteger(message?.seq)) return stream.destroy(new Error("Sequenza bridge non valida"));
      port.emit("message", message);
    }
    if (buffer.length > limit) stream.destroy(new Error("Frame bridge incompleto"));
  });
  return port;
}
