import { useState } from 'react';
import { Toaster } from 'react-hot-toast';
import { LayoutDashboard, Files, MessageSquare } from 'lucide-react';
import FileManager from './components/FileManager';
import ChatInterface from './components/ChatInterface';
import Dashboard from './components/Dashboard';

const TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'files', label: 'Files', icon: Files },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedFileIds, setSelectedFileIds] = useState([]);

  return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col">
      <Toaster position="top-right" toastOptions={{
        style: { background: '#1f2937', color: '#f9fafb', border: '1px solid #374151' }
      }} />

      {/* Top nav */}
      <header className="border-b border-gray-800 bg-gray-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg flex items-center justify-center text-sm font-bold">
              S
            </div>
            <span className="font-semibold text-white">SSC Chat Agent</span>
            <span className="hidden sm:block text-gray-600 text-sm">· AI-powered document Q&A</span>
          </div>

          <nav className="flex gap-1">
            {TABS.map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition
                    ${isActive ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-800'}`}>
                  <Icon size={15} />
                  <span className="hidden sm:inline">{tab.label}</span>
                  {tab.id === 'chat' && selectedFileIds.length > 0 && (
                    <span className="bg-blue-600 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center">
                      {selectedFileIds.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 py-6"
        style={{ height: 'calc(100vh - 3.5rem)', overflow: 'hidden' }}>
        <div className="h-full overflow-auto">
          {activeTab === 'dashboard' && <Dashboard />}
          {activeTab === 'files' && (
            <FileManager onSelectionChange={setSelectedFileIds} />
          )}
          {activeTab === 'chat' && (
            <div className="h-full" style={{ minHeight: '600px' }}>
              <ChatInterface selectedFileIds={selectedFileIds} />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
