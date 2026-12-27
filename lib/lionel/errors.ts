/** שגיאה שמגיעה למשתמש כמו שהיא (הודעה בעברית וקוד HTTP) */
export class LionelError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
