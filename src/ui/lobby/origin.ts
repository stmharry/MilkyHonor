import { accountHost } from '../../account-types.ts'
import { accountOrigin } from '../../meta/account-api.ts'

/** Rooms follow the account service, with the official host for static mirrors. */
export function roomOrigin(page: URL): string {
  return accountOrigin(page) ?? accountHost
}

export function roomSocket(page: URL): string {
  return roomOrigin(page).replace(/^http/, 'ws') + '/ws'
}
