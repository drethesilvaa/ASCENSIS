export type LiveActivityProps = { activityName: string; startedAt: number; metricLabel?: string };
export async function startLiveActivity(_props: LiveActivityProps) {}
export async function updateLiveActivity(_props: LiveActivityProps) {}
export function endLiveActivity() {}
