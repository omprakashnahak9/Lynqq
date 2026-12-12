// Live notes are shown in-app only; this helper just renders them as a
// readable transcript for the session card / summary fallback text.

export function notesToTranscript(
  notes: Array<{ at: Date | string; text: string }> | undefined,
): string {
  if (!notes || notes.length === 0) return '';
  return notes
    .map((note) => {
      const time = new Date(note.at).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      });
      return `[${time}] ${note.text}`;
    })
    .join('\n');
}
