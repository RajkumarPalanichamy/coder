import * as XLSX from 'xlsx';
import { formatStudentName } from './formatStudentName';
import { formatLevel } from './levels';

function formatDateOnly(date) {
  if (!date) return '';
  return new Date(date).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatTimeOnly(date) {
  if (!date) return '';
  return new Date(date).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(seconds || 0));
  return `${Math.floor(total / 60)}m ${total % 60}s`;
}

function formatStatus(status) {
  const text = String(status || 'submitted').replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Columns shared by both sheets. Attempt tells repeat sittings by one student apart. */
function studentColumns(submission) {
  return {
    Student: formatStudentName(submission),
    Email: (submission.student || submission.user)?.email || '',
  };
}

function rowAptitude(submission) {
  return {
    ...studentColumns(submission),
    Test: submission.test?.title || 'Unknown',
    Attempt: submission.attemptNumber ?? 1,
    Status: formatStatus(submission.status),
    'Correct Answers': submission.correctAnswers ?? 0,
    'Total Questions': submission.totalQuestions ?? 0,
    'Score (%)': submission.score ?? 0,
    'Time Used': formatDuration(submission.timeTaken),
    Date: formatDateOnly(submission.submittedAt),
    Time: formatTimeOnly(submission.submittedAt),
  };
}

function rowLevel(submission) {
  const date = submission.submitTime || submission.createdAt;
  return {
    ...studentColumns(submission),
    Language: submission.programmingLanguage || '',
    Category: submission.category || '',
    Level: formatLevel(submission.level),
    Attempt: submission.attemptNumber ?? 1,
    Status: formatStatus(submission.status),
    'Problems Solved': submission.solvedProblems ?? 0,
    'Total Problems': submission.totalProblems ?? 0,
    'Score (%)': submission.score ?? 0,
    'Time Used': formatDuration(submission.timeUsed),
    Date: formatDateOnly(date),
    Time: formatTimeOnly(date),
  };
}

/**
 * @param {Array} submissions
 * @param {string} fileName
 * @param {'level' | 'aptitude'} submissionType
 */
export const exportSubmissionsToExcel = (
  submissions,
  fileName = 'submissions.xlsx',
  submissionType = 'level'
) => {
  try {
    const excelData = submissions.map(submissionType === 'aptitude' ? rowAptitude : rowLevel);

    if (excelData.length === 0) {
      alert('No submissions to export');
      return false;
    }

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(excelData);

    const maxWidth = 50;
    const colWidths = {};
    const headers = Object.keys(excelData[0] || {});

    headers.forEach((key, index) => {
      const column = XLSX.utils.encode_col(index);
      const values = [key, ...excelData.map((row) => String(row[key] || ''))];
      const maxLength = Math.max(...values.map((val) => val.length), 4);
      colWidths[column] = Math.min(maxLength + 2, maxWidth);
    });

    ws['!cols'] = Object.keys(colWidths).map((col) => ({ wch: colWidths[col] }));

    XLSX.utils.book_append_sheet(wb, ws, 'Submissions');

    XLSX.writeFile(wb, fileName);

    return true;
  } catch (error) {
    console.error('Error exporting to Excel:', error);
    return false;
  }
};

export const exportSelectedSubmissionsToExcel = (
  allSubmissions,
  selectedIds,
  fileName = 'selected_submissions.xlsx',
  submissionType = 'level'
) => {
  const idSet = new Set(selectedIds.map((id) => String(id)));
  const selectedSubmissions = allSubmissions.filter((submission) =>
    idSet.has(String(submission._id))
  );

  if (selectedSubmissions.length === 0) {
    alert('No submissions selected for export');
    return false;
  }

  return exportSubmissionsToExcel(selectedSubmissions, fileName, submissionType);
};

export const downloadStudentImportTemplate = (fileName = 'student_import_template.xlsx') => {
  try {
    const wb = XLSX.utils.book_new();

    // Keep example accounts out of the upload sheet to prevent accidental imports.
    const ws = XLSX.utils.aoa_to_sheet([['First Name', 'Last Name', 'Email']]);
    ws['!cols'] = [{ wch: 20 }, { wch: 20 }, { wch: 32 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Students');

    const instructions = [
      { Instructions: 'Downloading this template does not create accounts. Fill the Students sheet, save it, then use Bulk Import and Start Import in the portal.' },
      { Instructions: 'Fill one row per student on the Students sheet. Keep the header row exactly as-is.' },
      { Instructions: 'Example only: First Name = Aditi, Last Name = Sharma, Email = aditi.sharma@example.com. Enter real student details on the Students sheet.' },
      { Instructions: 'Required columns: First Name, Last Name, Email.' },
      { Instructions: 'Each email must be unique - rows with an email already in use are skipped automatically.' },
      { Instructions: "Don't add a Password column - a common temporary password is set on the upload screen and applied to every student in this file." },
      { Instructions: 'To change a student password later, edit that student on the Students page.' },
      { Instructions: 'Large files (tens of thousands of rows) upload in automatic batches - keep the browser tab open until it finishes.' },
    ];
    const wsInfo = XLSX.utils.json_to_sheet(instructions);
    wsInfo['!cols'] = [{ wch: 95 }];
    XLSX.utils.book_append_sheet(wb, wsInfo, 'Instructions');

    XLSX.writeFile(wb, fileName);
    return true;
  } catch (error) {
    console.error('Error generating student import template:', error);
    return false;
  }
};

export const exportBulkImportReport = (rows, fileName = 'bulk_import_report.xlsx') => {
  try {
    if (!rows || rows.length === 0) return false;

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 8 }, { wch: 34 }, { wch: 40 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Skipped Rows');
    XLSX.writeFile(wb, fileName);
    return true;
  } catch (error) {
    console.error('Error exporting bulk import report:', error);
    return false;
  }
};

export const exportStudentsToExcel = (students, fileName = 'students.xlsx') => {
  try {
    const excelData = students.map((student) => ({
      Name: `${student.firstName || ''} ${student.lastName || ''}`.trim(),
      Email: student.email || '',
      Status: student.isActive ? 'Active' : 'Inactive',
      'Joined Date': student.createdAt ? new Date(student.createdAt).toLocaleDateString() : 'N/A',
      'Last Login': student.lastLogin ? new Date(student.lastLogin).toLocaleDateString() : 'N/A',
    }));

    if (excelData.length === 0) {
      alert('No students to export');
      return false;
    }

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(excelData);

    const maxWidth = 50;
    const colWidths = {};
    const headers = Object.keys(excelData[0] || {});

    headers.forEach((key, index) => {
      const column = XLSX.utils.encode_col(index);
      const values = [key, ...excelData.map((row) => String(row[key] || ''))];
      const maxLength = Math.max(...values.map((val) => val.length), 4);
      colWidths[column] = Math.min(maxLength + 2, maxWidth);
    });

    ws['!cols'] = Object.keys(colWidths).map((col) => ({ wch: colWidths[col] }));

    XLSX.utils.book_append_sheet(wb, ws, 'Students');

    XLSX.writeFile(wb, fileName);

    return true;
  } catch (error) {
    console.error('Error exporting students to Excel:', error);
    return false;
  }
};

