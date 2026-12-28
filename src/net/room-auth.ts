// The room socket can point at an arbitrary host supplied by another
// player. Only request a single-use WS ticket for the account server.
let binding: { socket: string; issue: () => Promise<string> } | undefined

export function bindRoomAccount(origin?: string, issue?: () => Promise<string>) {
  binding =
    origin?.startsWith('https://') && issue
      ? { socket: 'wss://' + new URL(origin).host + '/ws', issue }
      : undefined
}

export function roomTicket(socket: string) {
  const current = binding
  if (current?.socket !== socket) return
  return current.issue().then((ticket) => {
    if (current !== binding || !/^[\w-]{43}$/.test(ticket)) throw Error('Account changed')
    return ['milky', 'mh.' + ticket]
  })
}
