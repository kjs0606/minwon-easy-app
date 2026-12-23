import {
  CORE_COMPLAINTS_CATALOG,
  type CoreComplaintCatalogItem,
} from '../data/coreComplaints';
import { serverKeys } from './serverStatus';
import type {
  BenefitDataSource,
  BenefitItem,
  RequiredDocumentGuide,
} from '../types/complaint';

const CUSTOM_GOV24_KEY_STORAGE_KEY = 'minwon_easy_custom_gov24_api_key';
const GOV24_PROXY_BASE = '/api/gov24';
const GOV24_TIMEOUT_MS = 4000;

interface Gov24RawListItem {
  서비스ID?: string;
  서비스명?: string;
  서비스목적요약?: string;
  지원대상?: string;
  지원내용?: string;
  소관기관명?: string;
  신청방법?: string;
  전화문의?: string;
  부서명?: string;
}

interface Gov24RawDetailItem {
  서비스ID?: string;
  서비스명?: string;
  지원대상?: string;
  지원내용?: string;
  소관기관명?: string;
  신청방법?: string;
  전화문의?: string;
  문의처?: string;
  구비서류?: string;
  본인확인필요구비서류?: string;
}

interface Gov24ApiResponse<T> {
  page?: number;
  perPage?: number;
  totalCount?: number;
  currentCount?: number;
  matchCount?: number;
  data?: T[];
}

export interface Gov24NormalizedService {
  serviceId: string;
  name: string;
  target: string;
  content: string;
  organization: string;
  applicationMethod: string;
  contact: string;
  requiredDocumentsRaw: string;
  requiredDocumentsList: string[];
}

export interface Gov24LookupResult {
  source: BenefitDataSource;
  keywordsUsed: string[];
  services: Gov24NormalizedService[];
  matchedLocalCatalog?: CoreComplaintCatalogItem;
}

export function hasEnvGov24ApiKey(): boolean {
  return serverKeys.gov24;
}

export function getStoredGov24ApiKey(): string {
  try {
    return localStorage.getItem(CUSTOM_GOV24_KEY_STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveGov24ApiKey(key: string): void {
  const trimmed = key.trim();
  if (!trimmed) {
    clearGov24ApiKey();
    return;
  }
  localStorage.setItem(CUSTOM_GOV24_KEY_STORAGE_KEY, trimmed);
}

export function clearGov24ApiKey(): void {
  localStorage.removeItem(CUSTOM_GOV24_KEY_STORAGE_KEY);
}

export function getGov24ApiKeySource(): 'custom' | 'env' | 'none' {
  if (getStoredGov24ApiKey()) return 'custom';
  if (hasEnvGov24ApiKey()) return 'env';
  return 'none';
}

function cleanText(value?: string): string {
  if (!value) return '';
  return value.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
}

export function parseGov24RequiredDocuments(rawDocText: string): string[] {
  const cleaned = cleanText(rawDocText);
  if (!cleaned || cleaned === '없음' || cleaned === '해당없음' || cleaned === '-') {
    return [];
  }

  const chunks = cleaned
    .split(/\n|(?:\s*[○●■▪•-]\s+)|(?:\s*,\s*(?=[가-힣A-Za-z]))/)
    .map((part) =>
      part
        .replace(/^[0-9]+[.)]\s*/, '')
        .replace(/^[○●■▪•\-*·]\s*/, '')
        .trim(),
    )
    .filter((part) => part.length >= 2 && part !== '없음' && part !== '해당없음');

  const unique = Array.from(new Set(chunks));
  return unique.slice(0, 6);
}

async function fetchJsonWithSignal<T>(
  url: string,
  signal: AbortSignal,
): Promise<Gov24ApiResponse<T> | null> {
  // 직접 입력한 키만 헤더로 전달합니다. 없으면 서버에 보관된 키를 씁니다.
  const customKey = getStoredGov24ApiKey();
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...(customKey && { 'x-gov24-key': encodeURIComponent(customKey) }),
    },
    signal,
  });
  if (!res.ok) return null;
  const json = (await res.json()) as Gov24ApiResponse<T>;
  return json && Array.isArray(json.data) ? json : null;
}

async function searchServiceListByKeyword(
  keyword: string,
  signal: AbortSignal,
): Promise<Gov24RawListItem[]> {
  const baseParams = {
    page: '1',
    perPage: '5',
    returnType: 'JSON',
  };

  // 1차: 서비스명 LIKE 검색
  const nameParams = new URLSearchParams({
    ...baseParams,
    'cond[서비스명::LIKE]': keyword,
  });
  const byName = await fetchJsonWithSignal<Gov24RawListItem>(
    `${GOV24_PROXY_BASE}/serviceList?${nameParams.toString()}`,
    signal,
  );
  if (byName?.data && byName.data.length > 0) {
    return byName.data;
  }

  // 2차: 서비스목적요약 LIKE 검색
  const purposeParams = new URLSearchParams({
    ...baseParams,
    'cond[서비스목적요약::LIKE]': keyword,
  });
  const byPurpose = await fetchJsonWithSignal<Gov24RawListItem>(
    `${GOV24_PROXY_BASE}/serviceList?${purposeParams.toString()}`,
    signal,
  );
  return byPurpose?.data ?? [];
}

async function fetchServiceDetail(
  item: Gov24RawListItem,
  signal: AbortSignal,
): Promise<Gov24RawDetailItem | null> {
  const params = new URLSearchParams({
    page: '1',
    perPage: '5',
    returnType: 'JSON',
  });

  if (item.서비스ID) {
    params.set('cond[서비스ID::EQ]', item.서비스ID);
  } else if (item.서비스명) {
    params.set('cond[서비스명::LIKE]', item.서비스명);
  } else {
    return null;
  }

  const detailRes = await fetchJsonWithSignal<Gov24RawDetailItem>(
    `${GOV24_PROXY_BASE}/serviceDetail?${params.toString()}`,
    signal,
  );
  return detailRes?.data?.[0] ?? null;
}

function buildLocalFallback(
  keywords: string[],
  fallbackText: string,
  departmentHint?: string,
): Gov24LookupResult {
  const searchSpace = `${keywords.join(' ')} ${fallbackText} ${
    departmentHint ?? ''
  }`.toLowerCase();

  let bestMatch: CoreComplaintCatalogItem | undefined;
  let bestScore = 0;

  for (const item of CORE_COMPLAINTS_CATALOG) {
    let score = 0;
    for (const kw of item.keywords) {
      if (searchSpace.includes(kw.toLowerCase())) {
        score += 3;
      }
    }
    if (
      departmentHint &&
      item.department
        .toLowerCase()
        .includes(departmentHint.split(' ')[0].toLowerCase())
    ) {
      score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestMatch = item;
    }
  }

  const services: Gov24NormalizedService[] = bestMatch
    ? bestMatch.related_benefits.map((b, idx) => ({
        serviceId: `${bestMatch!.id}-local-${idx}`,
        name: b.name,
        target: b.eligibility,
        content: b.summary,
        organization: bestMatch!.department,
        applicationMethod: '관할 행정복지센터(동사무소) 방문 또는 온라인 신청',
        contact: `${bestMatch!.department} (정부민원안내 110)`,
        requiredDocumentsRaw: bestMatch!.required_documents.join(', '),
        requiredDocumentsList: bestMatch!.required_documents,
      }))
    : [];

  return {
    source: 'local',
    keywordsUsed: keywords,
    services,
    matchedLocalCatalog: bestMatch,
  };
}

/**
 * 행정안전부 보조금24 Open API 조회 (4초 타임아웃 + 오류/키 미입력/결과 0건 시 조용히 로컬 폴백)
 */
export async function fetchGov24ServicesWithFallback(
  rawKeywords: string[],
  fallbackText: string,
  departmentHint?: string,
): Promise<Gov24LookupResult> {
  const keywords = Array.from(
    new Set(
      rawKeywords
        .map((k) => k.trim())
        .filter((k) => k.length >= 2),
    ),
  ).slice(0, 2);

  const hasKey = Boolean(getStoredGov24ApiKey()) || serverKeys.gov24;
  if (!hasKey || keywords.length === 0) {
    return buildLocalFallback(keywords, fallbackText, departmentHint);
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => {
    controller.abort();
  }, GOV24_TIMEOUT_MS);

  try {
    const collectedMap = new Map<string, Gov24RawListItem>();

    for (const kw of keywords) {
      if (controller.signal.aborted) break;
      const list = await searchServiceListByKeyword(
        kw,
        controller.signal,
      );
      for (const item of list) {
        const key = item.서비스ID || item.서비스명 || '';
        if (key && !collectedMap.has(key)) {
          collectedMap.set(key, item);
        }
        if (collectedMap.size >= 3) break;
      }
      if (collectedMap.size >= 3) break;
    }

    const topItems = Array.from(collectedMap.values()).slice(0, 3);
    if (topItems.length === 0) {
      return buildLocalFallback(keywords, fallbackText, departmentHint);
    }

    // 상위 3건의 상세 정보(구비서류 포함) 병렬 조회
    const detailedList = await Promise.all(
      topItems.map(async (item): Promise<Gov24NormalizedService> => {
        let detail: Gov24RawDetailItem | null = null;
        try {
          if (!controller.signal.aborted) {
            detail = await fetchServiceDetail(
              item,
              controller.signal,
            );
          }
        } catch {
          // 상세 조회 실패 시 목록 데이터만으로 안전하게 구성
          detail = null;
        }

        const org =
          cleanText(detail?.소관기관명) ||
          cleanText(item.소관기관명) ||
          '관할 행정복지센터';
        const phone =
          cleanText(detail?.전화문의) ||
          cleanText(detail?.문의처) ||
          cleanText(item.전화문의);
        const contact = phone && !org.includes(phone) ? `${org} (${phone})` : org;

        const rawDocs =
          cleanText(detail?.구비서류) ||
          cleanText(detail?.본인확인필요구비서류) ||
          '';
        const parsedDocs = parseGov24RequiredDocuments(rawDocs);

        return {
          serviceId: item.서비스ID || detail?.서비스ID || item.서비스명 || '',
          name: cleanText(detail?.서비스명) || cleanText(item.서비스명) || '정부 지원 혜택',
          target: cleanText(detail?.지원대상) || cleanText(item.지원대상) || '지원 기준 확인 필요',
          content:
            cleanText(detail?.지원내용) ||
            cleanText(item.지원내용) ||
            cleanText(item.서비스목적요약) ||
            '세부 지원 내용은 소관 기관으로 문의해 주세요.',
          organization: org,
          applicationMethod:
            cleanText(detail?.신청방법) ||
            cleanText(item.신청방법) ||
            '관할 행정복지센터 방문 또는 정부24 신청',
          contact,
          requiredDocumentsRaw: rawDocs,
          requiredDocumentsList: parsedDocs,
        };
      }),
    );

    return {
      source: 'gov24',
      keywordsUsed: keywords,
      services: detailedList,
    };
  } catch {
    // 4초 타임아웃, 네트워크/CORS 오류 등 모든 예외 시 조용히 로컬 데이터로 폴백
    return buildLocalFallback(keywords, fallbackText, departmentHint);
  } finally {
    window.clearTimeout(timeoutId);
  }
}

/**
 * Gemini 2차 요약이 실패하거나 생략될 때를 대비한 보조금24 직접 매핑 헬퍼
 */
export function mapGov24ToBenefitItems(
  services: Gov24NormalizedService[],
): BenefitItem[] {
  return services.slice(0, 3).map((s) => ({
    name: s.name,
    eligibility: '확인필요',
    summary: s.content.length > 140 ? `${s.content.slice(0, 140)}...` : s.content,
    requiredDocuments:
      s.requiredDocumentsList.length > 0
        ? s.requiredDocumentsList
        : ['신분증 (상세 서류 문의)'],
    contactOrg: s.contact,
  }));
}

export function mapGov24ToRequiredDocumentGuides(
  services: Gov24NormalizedService[],
): RequiredDocumentGuide[] {
  const seen = new Set<string>();
  const guides: RequiredDocumentGuide[] = [];

  for (const s of services) {
    for (const docName of s.requiredDocumentsList) {
      if (seen.has(docName)) continue;
      seen.add(docName);
      guides.push({
        name: docName,
        requirement: '필수',
        whereToGet: `${s.organization} 방문 제출 또는 정부24(gov.kr)·복지로(bokjiro.go.kr)에서 확인·발급`,
        channelType: '온라인·방문',
        onlinePortalName: '정부24',
        onlineUrl: 'https://www.gov.kr',
        tip: s.applicationMethod
          ? `신청 방법: ${s.applicationMethod.slice(0, 70)}`
          : undefined,
      });
      if (guides.length >= 5) return guides;
    }
  }

  return guides;
}
