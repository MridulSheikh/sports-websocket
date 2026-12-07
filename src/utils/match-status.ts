import { MATCH_STATUS } from "../validation/matches.js";

export type MatchStatus = (typeof MATCH_STATUS)[keyof typeof MATCH_STATUS];
export type MatchDateTime = Date | string;

export interface MatchStatusInput {
  startTime: MatchDateTime;
  endTime: MatchDateTime;
}

export interface MutableMatchStatus extends MatchStatusInput {
  status: MatchStatus;
}

export function getMatchStatus(
  startTime: MatchDateTime,
  endTime: MatchDateTime,
  now: Date = new Date(),
): MatchStatus | null {
  const start = startTime instanceof Date ? startTime : new Date(startTime);
  const end = endTime instanceof Date ? endTime : new Date(endTime);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return null;
  }

  if (now < start) {
    return MATCH_STATUS.SCHEDULED;
  }

  if (now >= end) {
    return MATCH_STATUS.FINISHED;
  }

  return MATCH_STATUS.LIVE;
}

export async function syncMatchStatus(
  match: MutableMatchStatus,
  updateStatus: (status: MatchStatus) => Promise<unknown>,
): Promise<MatchStatus> {
  const nextStatus = getMatchStatus(match.startTime, match.endTime);

  if (!nextStatus) {
    return match.status;
  }

  if (match.status !== nextStatus) {
    await updateStatus(nextStatus);
    match.status = nextStatus;
  }

  return match.status;
}
