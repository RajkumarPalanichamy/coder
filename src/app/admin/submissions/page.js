'use client';
import { formatLevel } from '@/lib/levels';
import { useEffect, useState } from 'react';
import { 
  CheckCircle, 
  Clock, 
  Trash2, 
  ArrowUpDown,
  Layers,
  FileText,
  Award,
  Timer,
  FileSpreadsheet
} from 'lucide-react';
import AdminSidebar from '../../components/AdminSidebar';
import { useRouter } from 'next/navigation';
import { exportSubmissionsToExcel, exportSelectedSubmissionsToExcel } from '../../../lib/excelExport';
import { formatStudentName } from '@/lib/formatStudentName';
import { formatDateTime } from '@/lib/formatDateTime';
import { assessmentTitle, matchesSubmission } from '@/lib/submissionFilters';

const TABS = [
  { key: 'level', label: 'Level Submissions', icon: Layers },
  { key: 'aptitude', label: 'Aptitude Submissions', icon: FileText },
];

const TH = 'px-3 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider';
const TD = 'px-3 py-4 whitespace-nowrap text-sm text-gray-900';

const sortValue = (sub, key) =>
  key === 'score'
    ? sub.score ?? 0
    : new Date(sub.submitTime || sub.submittedAt || sub.createdAt).getTime() || 0;

export default function AdminSubmissionsPage() {
  const router = useRouter();
  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    router.push('/login');
  };
  const [testSubmissions, setTestSubmissions] = useState([]);
  const [levelSubmissions, setLevelSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sortConfig, setSortConfig] = useState({ key: 'date', direction: 'desc' });
  const [activeTab, setActiveTab] = useState('level'); // 'level' or 'aptitude'
  const [selectedSubmissions, setSelectedSubmissions] = useState([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [assessmentFilter, setAssessmentFilter] = useState('all');
  const isLevelTab = activeTab === 'level';

  useEffect(() => {
    setSelectedSubmissions([]);
  }, [query, statusFilter, assessmentFilter, activeTab]);

  useEffect(() => {
    fetchSubmissions();
  }, []);

  const fetchSubmissions = async () => {
    setLoading(true);
    setError(null);
    try {
      const [testRes, levelRes] = await Promise.all([
        fetch('/api/admin/tests/submissions', { credentials: 'include' }),
        fetch('/api/admin/submissions/level', { credentials: 'include' })
      ]);

      if (!testRes.ok || !levelRes.ok) {
        throw new Error('Failed to fetch submissions');
      }

      const testData = await testRes.json();
      const levelData = await levelRes.json();

      setTestSubmissions(testData.submissions || []);
      setLevelSubmissions(levelData.levelSubmissions || []);
    } catch (e) {
      console.error('Submissions fetch error:', e);
      setError(e.message);
      setTestSubmissions([]);
      setLevelSubmissions([]);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Are you sure you want to delete this submission?')) return;

    try {
      const url = isLevelTab
        ? `/api/admin/submissions/level?id=${id}`
        : `/api/admin/tests/submissions/${id}`;
      const response = await fetch(url, { method: 'DELETE', credentials: 'include' });

      // 404 means it is already gone, so the row should go too.
      if (!response.ok && response.status !== 404) {
        throw new Error('Failed to delete submission');
      }

      // Drop just this row: reloading the list would lose the admin's place in it.
      const without = (list) => list.filter((sub) => sub._id !== id);
      if (isLevelTab) setLevelSubmissions(without);
      else setTestSubmissions(without);
      setSelectedSubmissions((prev) => prev.filter((selectedId) => selectedId !== id));
    } catch (error) {
      console.error('Delete submission error:', error);
      alert('Failed to delete submission');
    }
  };

  const handleSelectSubmission = (submissionId) => {
    setSelectedSubmissions(prev =>
      prev.includes(submissionId)
        ? prev.filter(id => id !== submissionId)
        : [...prev, submissionId]
    );
  };

  const handleSelectAll = () => {
    setSelectedSubmissions(selectAll ? [] : visibleSubmissions.map(sub => sub._id));
  };

  const switchTab = (tab) => {
    setActiveTab(tab);
    setStatusFilter('all');
    setAssessmentFilter('all');
    setSelectedSubmissions([]);
  };

  const exportFileName = (prefix) =>
    `${prefix}${activeTab}_submissions_${new Date().toISOString().split('T')[0]}.xlsx`;

  const handleExportAll = () => {
    exportSubmissionsToExcel(visibleSubmissions, exportFileName(''), activeTab);
  };

  const handleExportSelected = () => {
    exportSelectedSubmissionsToExcel(
      visibleSubmissions,
      selectedSubmissions,
      exportFileName('selected_'),
      activeTab
    );
  };

  // Status styling helper
  const getStatusStyle = (status) => {
    switch (status) {
      case 'in_progress':
        return {
          color: 'bg-yellow-100 text-yellow-800',
          icon: Clock,
          text: 'In Progress'
        };
      case 'completed':
        return {
          color: 'bg-green-100 text-green-800',
          icon: CheckCircle,
          text: 'Completed'
        };
      case 'submitted':
        return {
          color: 'bg-indigo-100 text-indigo-800',
          icon: Award,
          text: 'Submitted'
        };
      case 'time_expired':
        return {
          color: 'bg-red-100 text-red-800',
          icon: Timer,
          text: 'Time Expired'
        };
      default:
        return {
          color: 'bg-gray-100 text-gray-800',
          icon: null,
          text: status
        };
    }
  };

  const tabSubmissions = isLevelTab ? levelSubmissions : testSubmissions;
  const visibleSubmissions = tabSubmissions
    .filter(sub => matchesSubmission(sub, query, statusFilter, assessmentFilter))
    .sort((a, b) => {
      const difference = sortValue(a, sortConfig.key) - sortValue(b, sortConfig.key);
      return sortConfig.direction === 'asc' ? difference : -difference;
    });
  const selectAll = visibleSubmissions.length > 0 && visibleSubmissions.every(sub => selectedSubmissions.includes(sub._id));
  const statusOptions = [...new Set(tabSubmissions.map(sub => sub.status).filter(Boolean))].sort();
  const assessmentOptions = [...new Set(tabSubmissions.map(assessmentTitle).filter(Boolean))].sort();

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading submissions...</p>
        </div>
      </div>
    );
  }

  const renderSortHeader = (key, label) => (
    <th className={TH}>
      <button
        type="button"
        className="flex items-center uppercase"
        onClick={() => setSortConfig({
          key,
          direction: sortConfig.key === key && sortConfig.direction === 'desc' ? 'asc' : 'desc'
        })}
      >
        {label}
        <ArrowUpDown className="h-4 w-4 ml-1" />
      </button>
    </th>
  );

  const renderStatus = (status) => {
    const { color, icon: StatusIcon, text } = getStatusStyle(status);
    return (
      <span className={`px-2 py-1 rounded text-xs font-medium ${color}`}>
        {StatusIcon && <StatusIcon className="h-4 w-4 inline-block mr-1" />}
        {text}
      </span>
    );
  };

  const renderScore = (score) => (
    <span className={`font-bold ${score >= 50 ? 'text-green-700' : 'text-red-600'}`}>
      {score ?? 0}%
    </span>
  );

  return (
    <div className="flex min-h-screen bg-white">
      <AdminSidebar onLogout={handleLogout} />
      <main className="flex-1 min-w-0 p-8">
        <h1 className="text-2xl font-bold mb-6">Submissions</h1>
        {error && (
          <div role="alert" className="mb-4 rounded-lg border border-indigo-300 bg-indigo-50 p-4 text-indigo-900">
            <p>{error}. Submission results are unavailable; this does not mean there are no submissions.</p>
            <button type="button" onClick={fetchSubmissions} className="mt-2 underline font-medium">Try again</button>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="flex space-x-1 mb-6 bg-white rounded-lg shadow p-1">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => switchTab(key)}
              className={`flex-1 px-4 py-2 rounded-md font-medium transition-colors ${
                activeTab === key
                  ? 'bg-indigo-600 text-white'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Icon className="w-4 h-4 inline-block mr-2" />
              {label}
            </button>
          ))}
        </div>

        <section className="mb-6 rounded-lg border border-indigo-200 bg-white p-4 space-y-3" aria-label="Submission filters">
          <p className="text-sm text-gray-600">Type a student name or email (for example a department code like ai24 or a college domain) to find students. Pick a {isLevelTab ? 'level' : 'test'} to see everyone who attempted it, and click the Score or Date header to sort. Export Filtered downloads only the matching rows; tick checkboxes to export selected rows.</p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex-1 min-w-48 text-sm font-medium text-gray-700">
              Student or assessment
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={isLevelTab ? 'Name, email, category or language' : 'Name, email or test title'} className="mt-1 w-full rounded border border-gray-300 px-3 py-2" />
            </label>
            <label className="text-sm font-medium text-gray-700">
              {isLevelTab ? 'Level' : 'Test'}
              <select value={assessmentFilter} onChange={e => setAssessmentFilter(e.target.value)} className="mt-1 block max-w-64 rounded border border-gray-300 px-3 py-2">
                <option value="all">All</option>
                {assessmentOptions.map(title => <option key={title} value={title}>{isLevelTab ? formatLevel(title) : title}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-gray-700">
              Status
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="mt-1 block rounded border border-gray-300 px-3 py-2">
                <option value="all">All statuses</option>
                {statusOptions.map(status => <option key={status} value={status}>{getStatusStyle(status).text}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => { setQuery(''); setStatusFilter('all'); setAssessmentFilter('all'); }} className="rounded border border-indigo-600 px-3 py-2 text-sm text-indigo-700">Clear filters</button>
          </div>
          <p className="text-sm text-gray-600" aria-live="polite">{visibleSubmissions.length} matching submission{visibleSubmissions.length === 1 ? '' : 's'}</p>
        </section>

        {/* Excel Export Buttons */}
        <div className="flex justify-end mb-4 space-x-2">
          <button
            onClick={handleExportSelected}
            disabled={selectedSubmissions.length === 0}
            className={`px-3 py-1 rounded flex items-center ${
              selectedSubmissions.length > 0
                ? 'bg-green-600 text-white hover:bg-green-700'
                : 'bg-gray-300 text-gray-500 cursor-not-allowed'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 mr-1" />
            Export Selected ({selectedSubmissions.length})
          </button>
          <button
            onClick={handleExportAll}
            className="px-3 py-1 rounded bg-green-600 text-white hover:bg-green-700 flex items-center"
          >
            <FileSpreadsheet className="w-4 h-4 mr-1" />
            Export Filtered
          </button>
        </div>

        <div className="overflow-x-auto bg-white shadow rounded-lg">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className={TH}>
                  <input
                    type="checkbox"
                    aria-label="Select all submissions"
                    checked={selectAll}
                    onChange={handleSelectAll}
                    className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                  />
                </th>
                <th className={TH}>Student</th>
                {isLevelTab ? (
                  <>
                    <th className={TH}>Level</th>
                    <th className={TH}>Category</th>
                  </>
                ) : (
                  <th className={TH}>Test</th>
                )}
                <th className={TH}>Attempt</th>
                <th className={TH}>Status</th>
                <th className={TH}>{isLevelTab ? 'Solved' : 'Correct'}</th>
                {renderSortHeader('score', 'Score')}
                <th className={TH}>Time Used</th>
                {renderSortHeader('date', 'Date')}
                <th className={TH}>Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {visibleSubmissions.map((sub) => {
                const name = formatStudentName(sub);
                const email = (sub.student || sub.user)?.email;
                const seconds = (isLevelTab ? sub.timeUsed : sub.timeTaken) || 0;

                return (
                  <tr key={sub._id} className="hover:bg-gray-50">
                    <td className={TD}>
                      <input
                        type="checkbox"
                        aria-label={`Select submission by ${name}`}
                        checked={selectedSubmissions.includes(sub._id)}
                        onChange={() => handleSelectSubmission(sub._id)}
                        className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                      />
                    </td>
                    <td className={TD}>
                      <div className="font-medium">{name}</div>
                      {email && email !== name && <div className="text-gray-500">{email}</div>}
                    </td>
                    {isLevelTab ? (
                      <>
                        <td className={TD}>
                          <span className="px-2 py-1 text-xs rounded-full font-medium bg-green-100 text-green-800">
                            {formatLevel(sub.level)}
                          </span>
                        </td>
                        <td className="px-3 py-4 text-sm text-gray-900">
                          <div className="font-medium">{sub.category}</div>
                          <div className="text-gray-500 capitalize">{sub.programmingLanguage}</div>
                        </td>
                      </>
                    ) : (
                      <td className="px-3 py-4 text-sm text-gray-900">{sub.test?.title || 'N/A'}</td>
                    )}
                    <td className={TD}>{sub.attemptNumber ?? 1}</td>
                    <td className={TD}>{renderStatus(sub.status)}</td>
                    <td className={TD}>
                      {isLevelTab
                        ? `${sub.solvedProblems}/${sub.totalProblems}`
                        : `${sub.correctAnswers ?? 0}/${sub.totalQuestions ?? 0}`}
                    </td>
                    <td className={TD}>{renderScore(sub.score)}</td>
                    <td className={TD}>{Math.floor(seconds / 60)}m {seconds % 60}s</td>
                    <td className="px-3 py-4 text-sm text-gray-900">{formatDateTime(sub.submitTime || sub.submittedAt || sub.createdAt)}</td>
                    <td className={`${TD} font-medium`}>
                      {isLevelTab && (
                        <button
                          onClick={() => router.push(`/admin/submissions/level/${sub._id}`)}
                          className="text-indigo-600 hover:text-indigo-900 mr-2"
                        >
                          View Details
                        </button>
                      )}
                      <button
                        onClick={() => handleDelete(sub._id)}
                        aria-label={`Delete submission by ${name}`}
                        className="text-red-600 hover:text-red-900"
                      >
                        <Trash2 className="h-4 w-4 inline" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {visibleSubmissions.length === 0 && (
          <div className="text-center py-8 bg-white rounded-lg shadow mt-4">
            <p className="text-gray-600">No {isLevelTab ? 'level' : 'aptitude'} submissions found.</p>
          </div>
        )}
      </main>
    </div>
  );
}
