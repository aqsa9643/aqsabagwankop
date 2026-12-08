import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  FileText,
  HelpCircle,
  Maximize2,
  MessageSquare,
  Minimize2,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ChatMessage, PdfDocMeta } from '../types';
import { api } from '../lib/api';

interface AiStudyChatbotProps {
  studentToken: string | null;
  studentName?: string | null;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  externalPrompt: string | null;
  clearExternalPrompt: () => void;
}

const HISTORY_STORAGE_KEY = 'elite-study-ai-chat-history-v1';

const WELCOME_MSG: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Welcome to the Elite Study Assistant. Ask me any Mathematics, Science, English, or Computer Science question, upload a study PDF for document-grounded Q&A, or ask about study room rules, seat fees, and booking status.',
  timestamp: new Date().toISOString(),
  mode: 'study',
};

export const AiStudyChatbot: React.FC<AiStudyChatbotProps> = ({
  studentToken,
  studentName,
  isOpen,
  setIsOpen,
  externalPrompt,
  clearExternalPrompt,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<'study' | 'pdf' | 'support'>('study');
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activePdf, setActivePdf] = useState<PdfDocMeta | null>(null);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage parse failures
    }
    return [WELCOME_MSG];
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
      // ignore quota failures
    }
  }, [messages]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen, isStreaming]);

  useEffect(() => {
    if (externalPrompt && isOpen) {
      setInput(externalPrompt);
      clearExternalPrompt();
    }
  }, [externalPrompt, isOpen, clearExternalPrompt]);

  const handleClear = () => {
    setMessages([WELCOME_MSG]);
    setErrorMsg(null);
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Please select a valid PDF (.pdf) study file.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('PDF must be 10 MB or smaller.');
      return;
    }

    setErrorMsg(null);
    setIsUploadingPdf(true);
    try {
      const base64Pdf = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read PDF file.'));
        reader.readAsDataURL(file);
      });

      const res = await api.uploadPdf(file.name, base64Pdf);
      setActivePdf(res.pdf);
      setMode('pdf');
      setMessages((prev) => [
        ...prev,
        {
          id: `pdf-notice-${Date.now()}`,
          role: 'assistant',
          mode: 'pdf',
          pdfName: res.pdf.fileName,
          timestamp: new Date().toISOString(),
          content: `Indexed "${res.pdf.fileName}" (${res.pdf.pageCount} page(s), ${res.pdf.charCount.toLocaleString()} extracted characters). Ask any question and I will answer strictly from this document.`,
        },
      ]);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsUploadingPdf(false);
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const prompt = (textOverride ?? input).trim();
    if (!prompt || isStreaming) return;

    if (mode === 'pdf' && !activePdf) {
      setErrorMsg('Upload a study PDF first, or switch to Study Tutor / Room Support.');
      return;
    }

    setErrorMsg(null);
    if (!textOverride) setInput('');

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: prompt,
      timestamp: new Date().toISOString(),
      mode,
      pdfName: activePdf?.fileName,
    };

    const assistantMsgId = `ast-${Date.now() + 1}`;
    const placeholderAssistant: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      mode,
    };

    const historyForApi = messages
      .filter((m) => m.id !== 'welcome' && m.content.trim().length > 0)
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg, placeholderAssistant]);
    setIsStreaming(true);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (studentToken) headers.Authorization = `Bearer ${studentToken}`;

      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: prompt,
          mode,
          history: historyForApi,
          pdfId: activePdf?.id,
        }),
      });

      if (!response.ok || !response.body) {
        let errText = `Assistant error (${response.status})`;
        try {
          const data = await response.json();
          if (data.error) errText = data.error;
        } catch {
          // ignore
        }
        throw new Error(errText);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      const processLine = (rawLine: string) => {
        const trimmed = rawLine.trim();
        if (!trimmed.startsWith('data:')) return;
        const payloadStr = trimmed.slice(5).trim();
        if (!payloadStr) return;
        const evt = JSON.parse(payloadStr) as { type: string; text?: string; error?: string };
        if (evt.type === 'delta' && evt.text) {
          accumulated += evt.text;
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantMsgId ? { ...m, content: accumulated } : m))
          );
        } else if (evt.type === 'error') {
          throw new Error(evt.error || 'Failed to generate AI response.');
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          processLine(line);
        }
      }

      if (buffer.trim()) {
        processLine(buffer);
      }

      if (!accumulated) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? { ...m, content: 'I could not generate a response. Please rephrase your question.' }
              : m
          )
        );
      }
    } catch (err) {
      const msg = (err as Error).message;
      setErrorMsg(msg);
      setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId || m.content.length > 0));
    } finally {
      setIsStreaming(false);
    }
  };

  const quickPrompts =
    mode === 'pdf'
      ? [
          'Summarize the key concepts in this PDF.',
          'Generate 5 exam questions from this document.',
        ]
      : mode === 'support'
      ? [
          'What are the study room rules and timings?',
          'Compare prices across Switch, PC, Group, and Board rooms.',
          ...(studentToken ? ['What is the status of my latest booking?'] : []),
        ]
      : [
          'Explain recursion with a step-by-step Computer Science example.',
          'Help me build a 4-hour exam revision schedule.',
        ];

  return (
    <div className="no-print">
      {/* Floating Launcher Button */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open AI Study Assistant"
          className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2.5 px-5 py-3.5 rounded-full bg-indigo-700 hover:bg-indigo-800 text-white font-semibold text-sm shadow-lg transition-transform hover:-translate-y-0.5 cursor-pointer"
        >
          <MessageSquare className="w-4 h-4" />
          <span className="whitespace-nowrap">Study AI Assistant</span>
        </button>
      )}

      {/* Expandable Chat Window */}
      {isOpen && (
        <aside
          aria-label="Elite AI Study & PDF Assistant"
          className={`fixed bottom-4 right-4 z-50 flex flex-col bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden transition-all ${
            expanded
              ? 'w-[min(700px,calc(100vw-2rem))] h-[min(82vh,740px)]'
              : 'w-[min(410px,calc(100vw-2rem))] h-[min(78vh,600px)]'
          }`}
        >
          {/* Header */}
          <div className="bg-slate-900 text-white px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display font-semibold text-sm truncate">
                Elite Study AI Assistant
              </p>
              <p className="text-xs text-slate-300 truncate">
                {studentName ? `Signed in: ${studentName}` : 'Study Tutor · PDF Q&A · Room Support'}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleClear}
                title="Clear conversation"
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                title={expanded ? 'Compact view' : 'Expand workspace'}
                className="hidden sm:inline-flex p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Close assistant"
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="p-2 bg-slate-50 border-b border-slate-200 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMode('study')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'study' ? 'bg-white text-slate-900 shadow-sm border border-slate-200' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Study Tutor
            </button>
            <button
              type="button"
              onClick={() => setMode('pdf')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'pdf' ? 'bg-white text-slate-900 shadow-sm border border-slate-200' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              PDF Q&amp;A
            </button>
            <button
              type="button"
              onClick={() => setMode('support')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'support' ? 'bg-white text-slate-900 shadow-sm border border-slate-200' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              Room Support
            </button>
          </div>

          {/* PDF Context Bar */}
          <div className="px-3 py-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={handlePdfUpload}
              className="hidden"
            />
            {activePdf ? (
              <div className="flex items-center justify-between w-full gap-2">
                <div className="min-w-0 flex items-center gap-2 text-slate-700">
                  <FileText className="w-4 h-4 text-indigo-700 shrink-0" />
                  <span className="truncate font-medium">{activePdf.fileName}</span>
                  <span className="text-slate-400 shrink-0 font-mono">({activePdf.pageCount}p)</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-indigo-700 hover:underline font-medium cursor-pointer"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePdf(null);
                      if (mode === 'pdf') setMode('study');
                    }}
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    title="Detach PDF"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={isUploadingPdf}
                onClick={() => fileInputRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-2 py-1.5 px-3 rounded-md border border-dashed border-slate-300 text-slate-700 hover:border-indigo-500 hover:text-indigo-700 font-medium transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {isUploadingPdf ? 'Extracting PDF text...' : 'Upload Study PDF for Grounded Q&A'}
              </button>
            )}
          </div>

          {/* Chat Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-indigo-700 text-white'
                      : 'bg-white border border-slate-200 text-slate-800'
                  }`}
                >
                  {msg.content || (isStreaming ? 'Thinking...' : '')}
                </div>
              </div>
            ))}

            {isStreaming && (
              <div className="text-xs text-slate-500 pl-1">
                Generating response...
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Quick Starters */}
          {messages.length <= 2 && (
            <div className="px-3 py-2 bg-white border-t border-slate-100 flex flex-wrap gap-1.5">
              {quickPrompts.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  onClick={() => sendMessage(qp)}
                  className="text-left text-xs px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                >
                  {qp}
                </button>
              ))}
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                mode === 'pdf'
                  ? activePdf
                    ? `Ask about ${activePdf.fileName}...`
                    : 'Upload a PDF above first...'
                  : mode === 'support'
                  ? 'Ask about rules, fees, timings, or booking status...'
                  : 'Ask a Math, CS, Science, or exam question...'
              }
              className="flex-1 min-w-0 px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-600"
            />
            <button
              type="submit"
              disabled={isStreaming || !input.trim()}
              aria-label="Send message"
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white transition-colors shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </aside>
      )}
    </div>
  );
};
