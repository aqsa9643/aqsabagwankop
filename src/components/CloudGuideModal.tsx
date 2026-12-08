import React from 'react';
import { CheckCircle2, Cloud, Server, Terminal, X } from 'lucide-react';

interface CloudGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CloudGuideModal: React.FC<CloudGuideModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Cloud API &amp; Python FastAPI Integration Guide
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              How this cloud-hosted API works right now and how to connect an optional standalone Python FastAPI service
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 text-sm text-slate-700 leading-relaxed">
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="flex items-center gap-2 font-semibold text-emerald-900">
              <CheckCircle2 className="w-4 h-4" />
              Live Cloud API Active Out-of-the-Box
            </div>
            <p className="mt-1 text-xs text-emerald-800">
              All seat management, ACID SQLite booking transactions, duplicate conflict detection, PDF extraction, and Gemini AI streaming run live on this server at <code className="font-mono">/api/*</code> without any extra local setup.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-display font-bold text-slate-900 flex items-center gap-2">
              <Cloud className="w-4 h-4 text-indigo-700" />
              Step 1: Verify Secrets in Cloud Hosting
            </h3>
            <p className="text-xs text-slate-600">
              Open <strong>Settings &rarr; Secrets</strong> in AI Studio (or your Cloud Run environment variables) and confirm <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">GEMINI_API_KEY</code> is set. Never place API keys in frontend React files.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-display font-bold text-slate-900 flex items-center gap-2">
              <Server className="w-4 h-4 text-indigo-700" />
              Step 2: Optional Standalone Python FastAPI Deployment (Free Tier)
            </h3>
            <p className="text-xs text-slate-600">
              A complete Python FastAPI service is included in <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">python_backend/main.py</code> with <code className="font-mono">requirements.txt</code> and <code className="font-mono">Dockerfile</code>. To host it separately on a free cloud provider (Render, Railway, or Google Cloud Run):
            </p>
            <ol className="list-decimal pl-5 space-y-1.5 text-xs text-slate-700">
              <li>Deploy the <code className="font-mono">python_backend/</code> folder as a Python Web Service.</li>
              <li>Set the start command to <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">uvicorn main:app --host 0.0.0.0 --port $PORT</code>.</li>
              <li>Add <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">GEMINI_API_KEY</code> in the Python service environment variables.</li>
              <li>Set <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">PYTHON_API_URL=https://your-fastapi-service.onrender.com</code> in this app&apos;s Secrets panel to automatically route AI chat streams through your Python service.</li>
            </ol>
          </div>

          <div className="space-y-2">
            <h3 className="font-display font-bold text-slate-900 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-indigo-700" />
              Step 3: Local Run Commands
            </h3>
            <pre className="p-3.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto">
{`# Run this full-stack application locally
npm install
npm run dev

# Or run the companion Python FastAPI server
cd python_backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8000`}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
