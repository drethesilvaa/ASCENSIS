export type ActivityWidgetProps = {
  activityName: string;
  startedAt: number;
  metricLabel?: string;
  logoUri?: string;
};

export function startActivityWidget(_props: ActivityWidgetProps) {}
export function updateActivityWidget(_props: ActivityWidgetProps) {}
export function endActivityWidget() {}
