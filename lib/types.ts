export interface EvaluationResult {
  openingHook: number;
  endingLingering: number;
  narrativeGap: number;
  surprise: number;
  total: number;
  comment: string;
  model?: string;
}

export interface DailyTopic {
  dateKey: string;
  displayDate: string;
  elapsedDays: number;
  wordIndex: number;
  word: string;
  totalWords: number;
}

export interface PostItem {
  id: string;
  topicDate: string;
  topicWord: string;
  opening: string;
  ending: string;
  scoreOpening: number;
  scoreEnding: number;
  scoreGap: number;
  scoreSurprise: number;
  scoreTotal: number;
  aiComment: string;
  votesCount: number;
  hasVoted: boolean;
  isMine: boolean;
  createdAt: string;
}

export interface ServiceStatus {
  geminiReady: boolean;
  dbReady: boolean;
}

export type SortMode = "latest" | "votes" | "score";
