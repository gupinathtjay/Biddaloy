// IndexedDB persistence for Offline Attendance Queue and Roster Cache

export interface QueuedAttendanceItem {
  id: string; // unique clientRecordId
  schoolId: number;
  classId: number;
  sectionId?: number | null;
  studentId: number;
  date: string;
  period: string;
  status: 'present' | 'absent' | 'late' | 'leave';
  notes?: string;
  clientRecordId: string;
  clientTimestamp: string;
  fromOfflineQueue: boolean;
}

const DB_NAME = 'biddaloy_offline_db';
const DB_VERSION = 1;
const QUEUE_STORE = 'attendance_queue';
const ROSTER_STORE = 'roster_cache';

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        db.createObjectStore(QUEUE_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(ROSTER_STORE)) {
        db.createObjectStore(ROSTER_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueAttendanceRecords(items: QueuedAttendanceItem[]): Promise<void> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    const store = tx.objectStore(QUEUE_STORE);
    for (const item of items) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getQueuedAttendanceRecords(schoolId?: number): Promise<QueuedAttendanceItem[]> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readonly');
    const store = tx.objectStore(QUEUE_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = (req.result as QueuedAttendanceItem[]) || [];
      resolve(schoolId ? rows.filter((r) => r.schoolId === schoolId) : rows);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function clearQueuedAttendanceIds(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    const store = tx.objectStore(QUEUE_STORE);
    for (const id of ids) {
      store.delete(id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function cacheStudentRoster(schoolId: number, students: unknown[]): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(ROSTER_STORE, 'readwrite');
      tx.objectStore(ROSTER_STORE).put({
        key: `school_${schoolId}`,
        students,
        cachedAt: new Date().toISOString(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal in private browsing
  }
}

export async function getCachedStudentRoster<T = unknown>(schoolId: number): Promise<T[]> {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(ROSTER_STORE, 'readonly');
      const req = tx.objectStore(ROSTER_STORE).get(`school_${schoolId}`);
      req.onsuccess = () => {
        const res = req.result as { students?: T[] } | undefined;
        resolve(res?.students ?? []);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}
