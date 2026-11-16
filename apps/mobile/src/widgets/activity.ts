export type ActivityWidgetProps = {
  activityName: string;
  startedAt: number;
  setCount: number;
  logoUri?: string;
};

export function startActivityWidget(_props: ActivityWidgetProps) {}
export function updateActivityWidget(_props: ActivityWidgetProps) {}
export function endActivityWidget() {}
