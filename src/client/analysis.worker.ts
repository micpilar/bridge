import type { BoardSummary } from '../shared/protocol';
import { analyseMatch, type MatchAnalysis } from '../shared/analysis';

interface AnalysisRequest {
  key: string;
  boards: BoardSummary[];
}

interface AnalysisResponse {
  key: string;
  analysis?: MatchAnalysis;
  error?: string;
}

self.onmessage = async (event: MessageEvent<AnalysisRequest>) => {
  const { key, boards } = event.data;
  try {
    const analysis = await analyseMatch(boards);
    const response: AnalysisResponse = { key, analysis };
    self.postMessage(response);
  } catch (error) {
    const response: AnalysisResponse = {
      key,
      error: error instanceof Error ? error.message : 'Analysis failed'
    };
    self.postMessage(response);
  }
};
