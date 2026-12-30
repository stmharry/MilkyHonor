import type { Words } from '../../sim/types.ts'
import type { SocialError } from '../../social.ts'

export const messages: Record<SocialError, Words> = {
  not_found: ['找不到這個暱稱或申請', 'Nickname or request not found', '找不到这个昵称或申请'],
  self: ['這是你自己的暱稱', 'That’s your nickname', '这是你自己的昵称'],
  already_friends: ['你們已是好友', 'You’re already friends', '你们已是好友'],
  already_pending: ['已送出申請，等待回覆', 'Request already pending', '已发送申请，等待回复'],
  limit_reached: [
    '已達上限，請先整理名單或禮物盒',
    'A friend list or gift box is full',
    '已达上限，请先整理列表或礼物盒',
  ],
  not_friends: ['需先互相加為好友', 'Become friends first', '需先互相加为好友'],
  invalid: ['請檢查暱稱或禮物內容', 'Check the nickname or gift details', '请检查昵称或礼物内容'],
  owned: ['好友已擁有這件造型', 'Your friend already owns this', '好友已拥有这件造型'],
  insufficient: ['金幣不足', 'Not enough coins', '金币不足'],
  daily_limit: [
    '今日次數已用完，世界標準時間午夜重置',
    'Daily limit reached. Resets at midnight UTC.',
    '今日次数已用完，协调世界时午夜重置',
  ],
  already_sent: ['已送出，無需重複傳送', 'Already sent', '已发送，无需重复发送'],
  offline: ['好友已離線', 'Friend is offline', '好友已离线'],
  no_room: ['目前沒有可加入的房間或隊伍', 'No open room or party', '目前没有可加入的房间或队伍'],
  expired: ['邀請已失效', 'Invitation expired', '邀请已失效'],
  rate_limited: ['操作太頻繁，請稍候再試', 'Too many requests. Try again shortly.', '操作太频繁，请稍后再试'],
  unavailable: [
    '暫時無法連線，請重新整理',
    'Connection unavailable. Refresh to retry.',
    '暂时无法连接，请刷新重试',
  ],
  login: ['請先登入帳號', 'Sign in to continue', '请先登录账号'],
  handle_required: ['請先設定專屬暱稱', 'Choose a unique nickname first', '请先设置专属昵称'],
  busy: ['目前無法加入，請稍後再試', 'Busy. Try again shortly.', '目前无法加入，请稍后再试'],
}
