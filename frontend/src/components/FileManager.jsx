import { useState, useEffect, useCallback } from 'react';
import {
  Upload, FileText, Trash2, RefreshCw, Edit2, Check, X,
  FileSpreadsheet, FileType, ChevronDown, ChevronUp, AlertCircle, Loader2
} from 'lucide-react';
import { listFiles, uploadFile, deleteFile, updateFile, reprocessFile } from '../api';
import toast from 'react-hot-toast';

const FILE_ICONS = {
  pdf: <FileText className="text-red-400" size={18} />,
  docx: <FileText className="text-blue-400" size={18} />,
  txt: <FileType className="text-gray-400" size={18} />,
  csv: <FileSpreadsheet className="text-green-400" size={18} />,
  xlsx: <FileSpreadsheet className="text-emerald-400" size={18} />,
  md: <FileType className="text-purple-400" size={18} />,
};

const STATUS_BADGE = {
  ready: 'bg-green-900/60 text-green-300 border border-green-700',
  processing: 'bg-yellow-900/60 text-yellow-300 border border-yellow-700 animate-pulse',
  error: 'bg-red-900/60 text-red-300 border border-red-700',
  deleted: 'bg-gray-800 text-gray-500',
};

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function EditRow({ file, onSave, onCancel }) {
  const [desc, setDesc] = useState(file.description || '');
  const [tags, setTags] = useState(file.tags || '');
  return (
    <tr className="bg-blue-950/20">
      <td colSpan={6} className="px-4 py-3">
        <div className="flex gap-3 items-center flex-wrap">
          <input
            className="flex-1 min-w-[200px] bg-gray-800 border border-gray-600 rounded px-3 py-1.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
            placeholder="Description..."
            value={desc}
            onChange={e => setDesc(e.target.value)}
          />
          <input
            className="w-48 bg-gray-800 border border-gray-600 rounded px-3 py-1.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
            placeholder="Tags (comma-sep)..."
            value={tags}
            onChange={e => setTags(e.target.value)}
          />
          <button onClick={() => onSave({ description: desc, tags })}
            className="p-2 bg-green-700 hover:bg-green-600 rounded text-white">
            <Check size={14} />
          </button>
          <button onClick={onCancel}
            className="p-2 bg-gray-700 hover:bg-gray-600 rounded text-white">
            <X size={14} />
          </button>
        </div>
      </td>
    </tr>
  );
}

export default function FileManager({ onSelectionChange }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [editingId, setEditingId] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [filterStatus, setFilterStatus] = useState('');
  const [filterType, setFilterType] = useState('');
  const [expiryDate, setExpiryDate] = useState("");
  const [expiryError, setExpiryError] = useState("");
  const [daysRemaining, setDaysRemaining] = useState(null);

  const load = useCallback(async () => {
    try {
      const params = {};
      if (filterStatus) params.status = filterStatus;
      if (filterType) params.file_type = filterType;
      const { data } = await listFiles(params);
      setFiles(data.files);
    } catch (e) {
      toast.error('Failed to load files');
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterType]);

  useEffect(() => { load(); }, [load]);

  // Auto-refresh processing files
  useEffect(() => {
    const processing = files.some(f => f.status === 'processing');
    if (!processing) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [files, load]);

  const handleUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    // Validate expiry date
    if (expiryDate) {
      const now = new Date();
      const exp = new Date(expiryDate);
      if (isNaN(exp.getTime()) || exp <= now) {
        setExpiryError("Expiry date must be in the future");
        return;
      }
    }
    setExpiryError("");
    const fd = new FormData();
    fd.append('file', file);
    if (expiryDate) fd.append('expiry_date', expiryDate);
    setUploading(true);
    setUploadProgress(0);
    try {
      await uploadFile(fd, (evt) => {
        setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
      });
      toast.success(`"${file.name}" uploaded — embedding in background`);
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
      setExpiryDate("");
      setDaysRemaining(null);
    }
  };

  const handleDelete = async (id, name) => {
    if (!confirm(`Delete "${name}"? This removes all its embeddings.`)) return;
    try {
      await deleteFile(id);
      toast.success('File deleted');
      setSelectedIds(prev => prev.filter(i => i !== id));
      load();
    } catch {
      toast.error('Delete failed');
    }
  };

  const handleSaveEdit = async (id, payload) => {
    try {
      await updateFile(id, payload);
      toast.success('Updated');
      setEditingId(null);
      load();
    } catch {
      toast.error('Update failed');
    }
  };

  const handleReprocess = async (id) => {
    try {
      await reprocessFile(id);
      toast.success('Re-embedding started');
      load();
    } catch {
      toast.error('Reprocess failed');
    }
  };

  const toggleSelect = (id) => {
    const next = selectedIds.includes(id)
      ? selectedIds.filter(i => i !== id)
      : [...selectedIds, id];
    setSelectedIds(next);
    onSelectionChange?.(next);
  };

  const toggleAll = () => {
    const readyIds = files.filter(f => f.status === 'ready').map(f => f.id);
    const next = selectedIds.length === readyIds.length ? [] : readyIds;
    setSelectedIds(next);
    onSelectionChange?.(next);
  };

  const totalChunks = files.reduce((s, f) => s + f.chunk_count, 0);

  return (
    <div className="h-full flex flex-col gap-4">
      {/* Header stats */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Total Files', value: files.length, color: 'text-blue-400' },
          { label: 'Ready', value: files.filter(f => f.status === 'ready').length, color: 'text-green-400' },
          { label: 'Total Chunks', value: totalChunks.toLocaleString(), color: 'text-purple-400' },
        ].map(s => (
          <div key={s.label} className="bg-gray-800 rounded-xl p-3 text-center border border-gray-700">
            <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
            <div className="text-gray-400 text-xs mt-0.5">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex items-center gap-3 flex-wrap">
        <label className={`flex items-center gap-2 px-4 py-2 rounded-lg cursor-pointer text-sm font-medium transition
          ${uploading ? 'bg-gray-700 text-gray-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-500 text-white'}`}>
          {uploading ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
          {uploading ? `Uploading ${uploadProgress}%` : 'Upload File'}
          <input type="file" className="hidden" onChange={handleUpload} disabled={uploading}
            accept=".pdf,.docx,.txt,.csv,.xlsx,.md" />
        </label>

        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-400">Expiry Date</label>
          <input
            type="date"
            className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-300 focus:outline-none focus:border-blue-500"
            value={expiryDate}
            min={new Date().toISOString().split('T')[0]}
            onChange={e => {
              setExpiryDate(e.target.value);
              if (e.target.value) {
                const now = new Date();
                const exp = new Date(e.target.value);
                if (exp > now) {
                  const diff = Math.ceil((exp - now) / (1000 * 60 * 60 * 24));
                  setDaysRemaining(diff);
                  setExpiryError("");
                } else {
                  setDaysRemaining(null);
                  setExpiryError("Expiry date must be in the future");
                }
              } else {
                setDaysRemaining(null);
                setExpiryError("");
              }
            }}
            disabled={uploading}
          />
          {expiryError && <div className="text-xs text-red-400 mt-1">{expiryError}</div>}
          {daysRemaining !== null && !expiryError && (
            <div className="text-xs text-blue-400 mt-1">Days remaining: {daysRemaining}</div>
          )}
        </div>

        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
          className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-300 focus:outline-none focus:border-blue-500">
          <option value="">All Status</option>
          <option value="ready">Ready</option>
          <option value="processing">Processing</option>
          <option value="error">Error</option>
        </select>

        <select value={filterType} onChange={e => setFilterType(e.target.value)}
          className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-300 focus:outline-none focus:border-blue-500">
          <option value="">All Types</option>
          {['pdf', 'docx', 'txt', 'csv', 'xlsx', 'md'].map(t => (
            <option key={t} value={t}>.{t}</option>
          ))}
        </select>

        <button onClick={load}
          className="ml-auto p-2 bg-gray-800 hover:bg-gray-700 rounded-lg border border-gray-700 text-gray-400 hover:text-white transition">
          <RefreshCw size={16} />
        </button>
      </div>

      {/* Upload progress bar */}
      {uploading && (
        <div className="h-1 bg-gray-800 rounded-full overflow-hidden">
          <div className="h-full bg-blue-500 transition-all duration-200"
            style={{ width: `${uploadProgress}%` }} />
        </div>
      )}

      {/* Selection hint */}
      {selectedIds.length > 0 && (
        <div className="text-xs text-blue-300 bg-blue-950/40 border border-blue-800 rounded-lg px-3 py-2">
          💬 {selectedIds.length} file{selectedIds.length > 1 ? 's' : ''} selected for chat — switch to Chat tab to query them
        </div>
      )}

      {/* Table */}
      <div className="flex-1 overflow-auto rounded-xl border border-gray-700">
        {loading ? (
          <div className="flex items-center justify-center h-40 text-gray-500">
            <Loader2 className="animate-spin mr-2" size={20} /> Loading files...
          </div>
        ) : files.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-40 text-gray-500 gap-2">
            <FileText size={32} className="opacity-30" />
            <p>No files yet. Upload a document to get started.</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-800/80 sticky top-0">
              <tr>
                <th className="px-3 py-3 text-left w-8">
                  <input type="checkbox" className="rounded" onChange={toggleAll}
                    checked={selectedIds.length === files.filter(f => f.status === 'ready').length && files.length > 0} />
                </th>
                <th className="px-3 py-3 text-left text-gray-400 font-medium">File</th>
                <th className="px-3 py-3 text-left text-gray-400 font-medium">Status</th>
                <th className="px-3 py-3 text-left text-gray-400 font-medium">Chunks</th>
                <th className="px-3 py-3 text-left text-gray-400 font-medium">Size</th>
                <th className="px-3 py-3 text-left text-gray-400 font-medium">Uploaded</th>
                <th className="px-3 py-3 text-right text-gray-400 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {files.map(file => [
                <tr key={file.id}
                  className={`hover:bg-gray-800/40 transition-colors ${selectedIds.includes(file.id) ? 'bg-blue-950/20' : ''}`}>
                  <td className="px-3 py-3">
                    <input type="checkbox" className="rounded" disabled={file.status !== 'ready'}
                      checked={selectedIds.includes(file.id)}
                      onChange={() => toggleSelect(file.id)} />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      {FILE_ICONS[file.file_type] || <FileText size={18} className="text-gray-400" />}
                      <div>
                        <div className="text-white font-medium truncate max-w-[200px]" title={file.original_filename}>
                          {file.original_filename}
                        </div>
                        {file.description && (
                          <div className="text-gray-500 text-xs truncate max-w-[200px]">{file.description}</div>
                        )}
                        {file.tags && (
                          <div className="flex gap-1 mt-0.5 flex-wrap">
                            {file.tags.split(',').map(t => (
                              <span key={t.trim()} className="bg-gray-700 text-gray-400 text-xs px-1.5 rounded">{t.trim()}</span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_BADGE[file.status] || STATUS_BADGE.deleted}`}>
                      {file.status}
                    </span>
                    {file.status === 'error' && (
                      <div title={file.error_message} className="text-red-400 mt-1 flex items-center gap-1 text-xs">
                        <AlertCircle size={12} /> Error
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 text-gray-300 font-mono text-xs">
                    {file.chunk_count.toLocaleString()}
                  </td>
                  <td className="px-3 py-3 text-gray-400 text-xs">{formatSize(file.file_size)}</td>
                  <td className="px-3 py-3 text-gray-500 text-xs">
                    {new Date(file.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-1 justify-end">
                      <button onClick={() => setEditingId(editingId === file.id ? null : file.id)}
                        title="Edit metadata"
                        className="p-1.5 rounded hover:bg-gray-700 text-gray-400 hover:text-blue-400 transition">
                        <Edit2 size={14} />
                      </button>
                      <button onClick={() => handleReprocess(file.id)}
                        title="Re-embed"
                        className="p-1.5 rounded hover:bg-gray-700 text-gray-400 hover:text-yellow-400 transition">
                        <RefreshCw size={14} />
                      </button>
                      <button onClick={() => handleDelete(file.id, file.original_filename)}
                        title="Delete"
                        className="p-1.5 rounded hover:bg-gray-700 text-gray-400 hover:text-red-400 transition">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>,
                editingId === file.id && (
                  <EditRow key={`edit-${file.id}`} file={file}
                    onSave={p => handleSaveEdit(file.id, p)}
                    onCancel={() => setEditingId(null)} />
                )
              ])}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
