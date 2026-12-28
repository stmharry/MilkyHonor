// The room socket can point at an arbitrary host supplied by another
// player. Only request a single-use WS ticket for the account server.
let binding: { socket: string; issue?: () => Promise<string> } | undefined

export function bindRoomAccount(origin?: string, issue?: () => Promise<string>) {
  binding =
    origin && /^https?:\/\//.test(origin)
      ? {
          socket: origin.replace(/^http/, 'ws') + '/ws',
          issue: origin.startsWith('https://') ? issue : undefined,
        }
      : undefined
}

// A signed-in player visiting another host has no account on that server.
// Treat the result like solo practice, without sending the host any credentials.
export function externalRoom(socket: string) {
  return !!binding && binding.socket !== socket
}

export function roomTicket(socket: string) {
  const current = binding
  if (current?.socket !== socket || !current.issue) return
  return current.issue().then((ticket) => {
    if (current !== binding || !/^[\w-]{43}$/.test(ticket)) throw Error('Account changed')
    return ['milky', 'mh.' + ticket]
  })
}
