
export enum ProcessingState {
  IDLE = 'IDLE',
  UPLOADING = 'UPLOADING',
  ANALYZING_AUDIO = 'ANALYZING_AUDIO',
  TRANSLATING = 'TRANSLATING',
  GENERATING_SPEECH = 'GENERATING_SPEECH',
  LIP_SYNCING = 'LIP_SYNCING', // Engineering Phase
  COMPLETED = 'COMPLETED',
  ERROR = 'ERROR'
}

export interface VideoMetadata {
  name: string;
  size: number;
  duration?: number;
  url: string;
  source: 'local' | 'youtube';
  dialect: 'egyptian' | 'standard';
  gender: 'male' | 'female';
  detectSpeakers?: boolean; // Toggle for multi-speaker
  manualScript?: string;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
}

export interface ScriptSegment {
  startTime: number;
  endTime: number;
  duration: number;
  originalText: string;
  translatedText?: string;
  generatedAudioDuration?: number;
  isRephrased?: boolean;
  speaker?: string; // Speaker Name
  gender?: 'male' | 'female'; // Inferred Gender
}

export interface SegmentAnalysis {
  index: number;
  targetDuration: number;
  generatedDuration: number;
  stretchFactor: number; 
  pitchCorrection: boolean;
  status: 'PERFECT' | 'STRETCHED' | 'COMPRESSED';
  speaker?: string; // For reporting
}

export interface EngineeringReport {
  originalWPM: number;
  targetWPM: number;
  compressionRatio: string;
  normalizationGain: string;
  totalSegments: number;
  perfectSyncSegments: number;
  timeStretchedSegments: number;
  segments: SegmentAnalysis[];
}

export interface DubbingResult {
  segments: ScriptSegment[];
  fullAudioUrl?: string;
  engineeringReport?: EngineeringReport;
}

export interface ProjectData {
  version: string;
  timestamp: number;
  state: ProcessingState;
  videoMeta: VideoMetadata | null;
  logs: LogEntry[];
  result: DubbingResult | null;
}
