import type { CommandDef } from './commands'
import { notificationSnapshot, setNotificationsOpen } from './notification-state'
import { IconBell } from './ui/icons'

export const NOTIFICATION_COMMANDS: CommandDef[] = [
  {
    id: 'show-notifications',
    label: 'Show notifications',
    group: 'App',
    icon: IconBell,
    defaultKeys: [],
    run: () => setNotificationsOpen(!notificationSnapshot().open)
  }
]
