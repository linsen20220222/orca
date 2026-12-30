import type { Automation } from '#shared/automations/automation-definition'
import type { AutomationPrecheckResult } from '#shared/automations/history/automation-run'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { runtimeBotOwnerNotice } from './bot-could-not-finish'

/** The local inbox may spot a meeting while the previous digest still awaits a receipt. */
export function feishuMeetingNotice(
  runtime: OrcaRuntimeService,
  automation: Automation,
  runId: string,
  result: AutomationPrecheckResult
): void {
  if (
    !automation.bot ||
    !automation.enabled ||
    automation.executionTargetType !== 'local' ||
    !automation.precheck?.command.endsWith('/orca-feishu-inbox/poll.py"') ||
    result.command !== automation.precheck.command ||
    result.error ||
    result.timedOut ||
    result.stdoutTruncated ||
    (result.exitCode !== 0 && result.exitCode !== 3) ||
    result.stdout.trim() !== 'ORCA_FEISHU_MEETING_V1'
  ) {
    return
  }
  const bot = runtime.parts.bots.records.list().find((entry) => entry.id === automation.bot?.botId)
  if (
    !bot ||
    bot.paused ||
    !bot.notifications.taskComplete ||
    runtime.parts.host.requireStore().getSettings().notifications?.agentTaskComplete === false
  ) {
    return
  }
  const owner = runtimeBotOwnerNotice(runtime)
  if (!owner.isOwnerAutomation?.(automation.bot)) {
    return
  }
  // Never put message text, meeting URLs or passcodes on the lock screen.
  owner.notify({
    id: `feishu-meeting:${runId}`,
    title: '飞书私聊 · 会议邀请',
    body: '收到新的会议邀请，请及时查看飞书私聊。',
    worktreeId: folderWorkspaceKey(bot.folderWorkspaceId),
    botId: bot.id,
    phone: false
  })
}
