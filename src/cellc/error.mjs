export class CellError extends Error {
  constructor(message) {
    super(message);
    this.name = "CellError";
  }
}
