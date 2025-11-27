
import React, { useState, useCallback, useEffect } from 'react';
import { Header } from './components/Header';
import { VideoUploader } from './components/VideoUploader';
import { PipelineStatus } from './components/PipelineStatus';
import { VideoPlayer } from './components/VideoPlayer';
import { ProcessingState, VideoMetadata, LogEntry, DubbingResult, ProjectData } from './types';
import { generateTechScript, parseTimestampedScript, translateSmartSegments, generateTimelineAudio } from './services/geminiService';

export default function App() {
  const [state, setState] = useState<ProcessingState>(ProcessingState.IDLE);
  const [videoMeta, setVideoMeta] = useState<VideoMetadata | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [result, setResult] = useState<DubbingResult | null>(null);
  
  const addLog = useCallback((message: string, type: LogEntry['type'] = 'info') => {
    setLogs(prev => [...prev, {
      id: Math.random().toString(36).substr(2, 9),
      timestamp: new Date().toLocaleTimeString('ar-EG'),
      message,
      type
    }]);
  }, []);

  useEffect(() => {
    const el = document.getElementById('logs-container');
    if (el) el.scrollTop = el.scrollHeight;
  }, [logs]);

  // --- SAVE & LOAD ---
  const handleSaveProject = () => {
    if (!videoMeta && logs.length === 0) return;

    const projectData: ProjectData = {
      version: "1.0",
      timestamp: Date.now(),
      state,
      // If local source, we cannot save the blob URL as it is transient. We clear it.
      videoMeta: videoMeta ? {
        ...videoMeta,
        url: videoMeta.source === 'local' ? '' : videoMeta.url
      } : null,
      logs,
      result
    };

    const blob = new Blob([JSON.stringify(projectData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `egycode-dub-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    addLog('تم حفظ المشروع بنجاح.', 'success');
  };

  const handleLoadProject = async (file: File) => {
    try {
      const text = await file.text();
      const data: ProjectData = JSON.parse(text);

      if (!data.version || !data.videoMeta) {
        throw new Error("ملف مشروع غير صالح");
      }

      setVideoMeta(data.videoMeta);
      setLogs(data.logs);
      setResult(data.result);
      
      // If result exists, we are completed, otherwise Idle to allow restart
      if (data.result && data.result.fullAudioUrl) {
         setState(ProcessingState.COMPLETED);
      } else {
         // If we were in middle of processing, revert to IDLE but keep logs
         setState(ProcessingState.IDLE);
         if (data.state !== ProcessingState.COMPLETED && data.state !== ProcessingState.IDLE) {
            addLog('تم استعادة المشروع. يرجى إعادة بدء المعالجة.', 'warning');
         }
      }

      if (data.videoMeta.source === 'local' && !data.videoMeta.url) {
        addLog('تنبيه: الملف المحلي مفقود. يرجى إعادة ربط الفيديو في المشغل.', 'warning');
      } else {
        addLog('تم تحميل المشروع بنجاح.', 'success');
      }

    } catch (e: any) {
      console.error(e);
      addLog(`فشل تحميل المشروع: ${e.message}`, 'error');
    }
  };

  const handleUpdateVideoSource = (file: File) => {
    if (!videoMeta) return;
    const newUrl = URL.createObjectURL(file);
    setVideoMeta({
      ...videoMeta,
      url: newUrl
    });
    addLog('تم تحديث مصدر الفيديو.', 'success');
  };

  // --- PIPELINE ---

  const processPipeline = async (meta: VideoMetadata) => {
    setVideoMeta(meta);
    setState(ProcessingState.UPLOADING);
    setLogs([]);

    try {
      addLog(`بدء هندسة الصوت للفيديو: ${meta.name}`, 'info');
      if (meta.detectSpeakers) addLog('تم تفعيل وضع تعدد المتحدثين (Multi-Speaker).', 'info');
      await new Promise(resolve => setTimeout(resolve, 500));

      // Phase 1: Analysis
      let rawScript = "";
      if (meta.manualScript) {
          addLog('Phase 1: تحليل الطوابع الزمنية (SRT Analysis)...', 'info');
          rawScript = meta.manualScript;
      } else {
          addLog('تحذير: لا يوجد ملف SRT. جاري التوليد التلقائي...', 'warning');
          rawScript = await generateTechScript(meta.name);
      }
      setState(ProcessingState.ANALYZING_AUDIO);
      
      const segments = parseTimestampedScript(rawScript);
      if (segments.length === 0) throw new Error("تنسيق الملف غير صالح");
      addLog(`تم استخراج ${segments.length} جملة.`, 'success');

      // Phase 2: Semantic Translation
      setState(ProcessingState.TRANSLATING);
      addLog('Phase 2: ترجمة دلالية مع ضبط التوقيت (Semantic Time-Fitting)...', 'info');
      const translatedSegments = await translateSmartSegments(segments, meta.dialect, meta.detectSpeakers);
      
      // Phase 3-6: Audio Engineering
      setState(ProcessingState.LIP_SYNCING); 
      addLog('Phase 3-6: هندسة الصوت (Time-Stretching, OLA, Mastering)...', 'info');
      
      const audioResult = await generateTimelineAudio(translatedSegments, meta.gender);
      addLog(`تمت هندسة الصوت بنجاح. ضغط: ${audioResult.engineeringReport?.compressionRatio}`, 'success');

      setResult({
        segments: translatedSegments,
        fullAudioUrl: audioResult.fullAudioUrl,
        engineeringReport: audioResult.engineeringReport
      });
      setState(ProcessingState.COMPLETED);

    } catch (error: any) {
      console.error(error);
      addLog(`خطأ في المعالجة: ${error.message}`, 'error');
      setState(ProcessingState.ERROR);
    }
  };

  const handleReset = () => {
    setState(ProcessingState.IDLE);
    setVideoMeta(null);
    setResult(null);
    setLogs([]);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 selection:bg-cyan-500/30">
      <Header 
        onSave={handleSaveProject} 
        onLoad={handleLoadProject} 
        canSave={!!videoMeta}
      />
      <main className="container mx-auto px-4 py-8">
        {state === ProcessingState.IDLE && (
          <>
            <div className="text-center mb-8 mt-4">
              <h2 className="text-4xl md:text-5xl font-extrabold text-white mb-4 tracking-tight leading-tight font-cairo">
                Egy<span className="text-cyan-400">Code</span>Dub
              </h2>
              <p className="text-lg text-slate-400 max-w-2xl mx-auto font-light font-cairo">
                منصة الدبلجة الهندسية المتزامنة (Studio Grade Engineering).
              </p>
            </div>
            <VideoUploader onUpload={processPipeline} />
          </>
        )}

        {(state !== ProcessingState.IDLE && state !== ProcessingState.COMPLETED && state !== ProcessingState.ERROR) && (
          <PipelineStatus currentState={state} logs={logs} />
        )}

        {state === ProcessingState.ERROR && (
           <div className="text-center mt-12">
             <h3 className="text-xl font-bold text-white">فشل النظام</h3>
             <button onClick={handleReset} className="mt-6 px-6 py-2 bg-slate-800 rounded hover:bg-slate-700 text-white">إعادة المحاولة</button>
           </div>
        )}

        {state === ProcessingState.COMPLETED && result && videoMeta && (
          <VideoPlayer 
            metadata={videoMeta} 
            result={result} 
            onReset={handleReset}
            onUpdateVideoSource={handleUpdateVideoSource}
          />
        )}
      </main>
    </div>
  );
}
