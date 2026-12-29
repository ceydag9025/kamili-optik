const STORAGE_KEYS = {
  STUDENTS: 'omr_students_v1',
  ANSWER_KEY: 'omr_answer_key_v1',
  RESULTS: 'omr_results_v1'
};

export const ANSWER_KEY_STUDENT_NO = '000000000';

export const DEFAULT_STUDENTS = [
  { studentNo: '234442001', fullName: 'Halil Arslan' },
  { studentNo: '234442003', fullName: 'Elif Karaca' },
  { studentNo: '234442006', fullName: 'Mert Yıldırım' },
  { studentNo: '234442007', fullName: 'Zeynep Aydın' },
  { studentNo: '234442011', fullName: 'Kerem Demir' },
  { studentNo: '254442008', fullName: 'Kamile Araz' }
];

export function initStudents() {
  const existing = localStorage.getItem(STORAGE_KEYS.STUDENTS);
  if (!existing) {
    localStorage.setItem(STORAGE_KEYS.STUDENTS, JSON.stringify(DEFAULT_STUDENTS));
    return [...DEFAULT_STUDENTS];
  }
  try {
    const parsed = JSON.parse(existing);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [...DEFAULT_STUDENTS];
  } catch {
    localStorage.setItem(STORAGE_KEYS.STUDENTS, JSON.stringify(DEFAULT_STUDENTS));
    return [...DEFAULT_STUDENTS];
  }
}

export function findStudentByNo(studentNo) {
  const cleanNo = String(studentNo || '').trim();
  const students = initStudents();
  return students.find((s) => s.studentNo === cleanNo) || null;
}

export function saveCustomStudentName(studentNo, fullName) {
  const cleanNo = String(studentNo || '').trim();
  const cleanName = String(fullName || '').trim();
  if (!/^\d{9}$/.test(cleanNo) || !cleanName) return false;

  const students = initStudents();
  const idx = students.findIndex((s) => s.studentNo === cleanNo);
  if (idx >= 0) {
    students[idx].fullName = cleanName;
  } else {
    students.push({ studentNo: cleanNo, fullName: cleanName });
  }
  localStorage.setItem(STORAGE_KEYS.STUDENTS, JSON.stringify(students));
  return true;
}

export function getAnswerKey() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ANSWER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveAnswerKey(keyData) {
  localStorage.setItem(STORAGE_KEYS.ANSWER_KEY, JSON.stringify(keyData));
}

export function deleteAnswerKey() {
  localStorage.removeItem(STORAGE_KEYS.ANSWER_KEY);
}

export function getResults() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.RESULTS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addResult(resultItem) {
  const results = getResults();
  results.unshift(resultItem);
  localStorage.setItem(STORAGE_KEYS.RESULTS, JSON.stringify(results));
  return results;
}

export function clearResultsKeepAnswerKey() {
  localStorage.setItem(STORAGE_KEYS.RESULTS, JSON.stringify([]));
}