/** The Claude conversation running this command. Its ORCA_TAB_ID can be another tab's: see moved-caller.ts. */
export function callerSession(): { callerSessionId?: string } {
  const callerSessionId = process.env.CLAUDE_CODE_SESSION_ID
  return callerSessionId ? { callerSessionId } : {}
}
