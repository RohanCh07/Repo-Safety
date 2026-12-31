/** A problem with the link or the download. The message is safe to show to users. */
export class SourceError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
    this.name = "SourceError";
  }
}
