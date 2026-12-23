import {
  COMPLAINT_STATUS_STEPS,
  type ComplaintStatus,
  type StatusStepNumber,
  type UserComplaintRecord,
} from '../types/complaint';

const OVERVIEW_STORAGE_KEY = 'minwon_easy_overview_v3';
const LEGACY_KEYS = [
  'minwon_easy_complaints_v1',
  'minwon_easy_status_v2',
  // 예전 설정 창에서 저장한 API 키
  'minwon_easy_custom_api_key',
  'minwon_easy_custom_gov24_api_key',
];

export function formatKoreanDateTime(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * 보안: 구버전 저장 키가 남아있다면 즉시 정리
 */
export function purgeLegacyComplaintStorage(): void {
  try {
    for (const key of LEGACY_KEYS) {
      if (localStorage.getItem(key) !== null) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * 성명 + 생년월일 6자리 + 비밀번호 4자리를 브라우저 내장 Web Crypto API(SHA-256)로 단방향 해시 변환
 */
export async function generateUserLookupKey(
  name: string,
  birth6: string,
  pin4: string,
): Promise<string> {
  const cleanName = name.trim().replace(/\s+/g, '');
  const cleanBirth = birth6.replace(/\D/g, '').slice(0, 6);
  const cleanPin = pin4.replace(/\D/g, '').slice(0, 4);

  if (!cleanName || cleanBirth.length !== 6 || cleanPin.length !== 4) {
    return '';
  }

  const rawPayload = `minwon-easy-v3::${cleanName}|${cleanBirth}|${cleanPin}`;
  const encoded = new TextEncoder().encode(rawPayload);
  const digestBuffer = await crypto.subtle.digest('SHA-256', encoded);
  const hashArray = Array.from(new Uint8Array(digestBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 조회용 비밀번호 4자리 결정 (미입력 시 연락처 뒤 4자리를 기본값으로 사용)
 */
export function resolveLookupPin4(lookupPin: string, phone: string): string {
  const explicitDigits = lookupPin.replace(/\D/g, '');
  if (explicitDigits.length === 4) {
    return explicitDigits;
  }
  const phoneDigits = phone.replace(/\D/g, '');
  if (phoneDigits.length >= 4) {
    return phoneDigits.slice(-4);
  }
  return '';
}

export function loadUserComplaintRecords(): UserComplaintRecord[] {
  purgeLegacyComplaintStorage();
  try {
    const raw = localStorage.getItem(OVERVIEW_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is UserComplaintRecord =>
          Boolean(item) &&
          typeof item.userKey === 'string' &&
          typeof item.receiptId === 'string' &&
          typeof item.category === 'string' &&
          typeof item.title === 'string' &&
          typeof item.department === 'string' &&
          typeof item.createdAt === 'string' &&
          typeof item.statusStep === 'number',
      )
      .map((item) => ({
        userKey: item.userKey,
        receiptId: item.receiptId,
        category: item.category,
        title: item.title,
        department: item.department,
        createdAt: item.createdAt,
        statusStep: Math.min(4, Math.max(1, item.statusStep)) as StatusStepNumber,
        benefitsSummary: Array.isArray(item.benefitsSummary)
          ? item.benefitsSummary.filter(
              (b): b is string => typeof b === 'string' && b.trim().length > 0,
            )
          : [],
      }));
  } catch {
    return [];
  }
}

function persistUserComplaintRecords(records: UserComplaintRecord[]): void {
  try {
    // 데이터 최소화 강제: 오직 지정된 8개 비식별 필드만 저장 (성명·생년월일·비밀번호·주민번호·연락처 절대 미저장)
    const minimized: UserComplaintRecord[] = records.map((r) => ({
      userKey: r.userKey,
      receiptId: r.receiptId,
      category: r.category,
      title: r.title,
      department: r.department,
      createdAt: r.createdAt,
      statusStep: r.statusStep,
      benefitsSummary: r.benefitsSummary,
    }));
    localStorage.setItem(OVERVIEW_STORAGE_KEY, JSON.stringify(minimized));
  } catch {
    // ignore quota errors
  }
}

export function generateReceiptId(
  existing: UserComplaintRecord[] = loadUserComplaintRecords(),
): string {
  const year = new Date().getFullYear();
  const existingSet = new Set(existing.map((r) => r.receiptId));
  for (let i = 0; i < 60; i += 1) {
    const random4 = Math.floor(1000 + Math.random() * 9000);
    const candidate = `EASY-${year}-${random4}`;
    if (!existingSet.has(candidate)) {
      return candidate;
    }
  }
  return `EASY-${year}-${Date.now().toString().slice(-4)}`;
}

export function saveUserComplaintRecord(
  record: UserComplaintRecord,
): UserComplaintRecord[] {
  const current = loadUserComplaintRecords();
  const updated = [record, ...current];
  persistUserComplaintRecords(updated);
  return updated;
}

/**
 * SHA-256 userKey와 일치하는 본인의 전체 민원 기록 조회
 */
export function findComplaintsByUserKey(userKey: string): UserComplaintRecord[] {
  if (!userKey) return [];
  const all = loadUserComplaintRecords();
  return all.filter((item) => item.userKey === userKey);
}

export function advanceUserComplaintStep(
  receiptId: string,
  userKey: string,
): UserComplaintRecord[] {
  const all = loadUserComplaintRecords();
  const updated = all.map((item) => {
    if (item.receiptId !== receiptId || item.userKey !== userKey) {
      return item;
    }
    const nextStep = Math.min(4, item.statusStep + 1) as StatusStepNumber;
    return {
      ...item,
      statusStep: nextStep,
    };
  });
  persistUserComplaintRecords(updated);
  return updated.filter((item) => item.userKey === userKey);
}

export function getLatestUserComplaintRecord(): UserComplaintRecord | null {
  const records = loadUserComplaintRecords();
  return records[0] ?? null;
}

export function getStatusLabel(step: StatusStepNumber): ComplaintStatus {
  return COMPLAINT_STATUS_STEPS[step - 1] ?? '접수 완료';
}
