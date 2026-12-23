import { DOCUMENT_ISSUANCE_REFERENCE } from '../data/coreComplaints';
import type { GeminiContents, GeminiTask } from './geminiPrompts';
import {
  fetchGov24ServicesWithFallback,
  mapGov24ToBenefitItems,
  mapGov24ToRequiredDocumentGuides,
  type Gov24NormalizedService,
} from './gov24Service';
import type {
  BenefitDataSource,
  BenefitItem,
  ChatMessage,
  DocumentChannelType,
  DocumentRequirementLevel,
  GeminiAnalysisResult,
  RequiredDocumentGuide,
} from '../types/complaint';

const ACCIDENTAL_PATTERNS =
  /^(아+|어+|음+|에+|응+|오+|우+|흐+|하+|저+|그+|잠깐|잠시만|여보세요|테스트|test|[.?!,~…\s]+)$/i;

export function isSubstantiveUtterance(text: string): boolean {
  const cleaned = text.replace(/[.?!,~…\s]+/g, '').trim();
  if (cleaned.length < 2) return false;
  if (ACCIDENTAL_PATTERNS.test(cleaned)) return false;
  return cleaned.length >= 4;
}

const SERVICE_SETUP_MESSAGE =
  'AI 안내 서비스를 지금 사용할 수 없습니다. 창구 직원에게 문의해 주세요.';

/** 서버의 키가 없거나 거부된 상태 (사용자가 해결할 수 없는 설정 오류) */
export class AiNotConfiguredError extends Error {
  constructor() {
    super(SERVICE_SETUP_MESSAGE);
    this.name = 'AiNotConfiguredError';
  }
}

function sanitizeRequirement(value: string): DocumentRequirementLevel {
  if (
    value === '필수' ||
    value === '선택' ||
    value === '해당 시 필수' ||
    value === '서류 불필요'
  ) {
    return value;
  }
  return '필수';
}

function sanitizeChannelType(value: string): DocumentChannelType {
  if (
    value === '온라인·방문' ||
    value === '방문 발급' ||
    value === '직접 지참' ||
    value === '해당 기관 발급' ||
    value === '별도 서류 없음'
  ) {
    return value;
  }
  return '방문 발급';
}

function normalizeRequiredDocuments(
  rawList: unknown,
): RequiredDocumentGuide[] {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter(
      (d): d is RequiredDocumentGuide =>
        Boolean(d) && typeof d.name === 'string' && d.name.trim().length > 0,
    )
    .map((d) => ({
      name: d.name.trim(),
      requirement: sanitizeRequirement(d.requirement),
      whereToGet:
        d.whereToGet?.trim() ||
        '가까운 행정복지센터(동사무소) 또는 정부24에서 안내받으실 수 있습니다.',
      channelType: sanitizeChannelType(d.channelType),
      onlinePortalName: d.onlinePortalName?.trim() || undefined,
      onlineUrl: d.onlineUrl?.trim() || undefined,
      tip: d.tip?.trim() || undefined,
    }));
}

function normalizeBenefits(rawList: unknown): BenefitItem[] {
  if (!Array.isArray(rawList)) return [];
  return (rawList as BenefitItem[]).map((b) => ({
    name: b.name || '공공 지원 혜택',
    eligibility:
      b.eligibility === '높음' ||
      b.eligibility === '보통' ||
      b.eligibility === '확인필요'
        ? b.eligibility
        : '확인필요',
    summary: b.summary || '',
    requiredDocuments: Array.isArray(b.requiredDocuments)
      ? b.requiredDocuments
      : [],
    contactOrg: b.contactOrg || '관할 행정복지센터',
  }));
}

async function generateText(
  task: GeminiTask,
  contents: GeminiContents,
): Promise<string> {
  // 키는 서버에만 있으므로 항상 서버 함수를 거칩니다.
  const res = await fetch('/api/gemini', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ task, contents }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    text?: string;
    error?: string;
  };
  if (data.error === 'GEMINI_API_KEY is not configured' || data.error === 'server key rejected') {
    throw new AiNotConfiguredError();
  }
  if (!res.ok) throw new Error(`${res.status} ${data.error ?? ''}`);
  return data.text ?? '';
}

/**
 * 2단계 연동: 보조금24 API에서 실시간 조회된 공식 혜택·구비서류를 어르신 맞춤형 쉬운 요약으로 정제
 */
async function summarizeGov24ForCitizen(
  userSummaryText: string,
  gov24Services: Gov24NormalizedService[],
  baseRequiredDocs: RequiredDocumentGuide[],
): Promise<{
  benefits: BenefitItem[];
  requiredDocuments: RequiredDocumentGuide[];
} | null> {
  const prompt = `다음은 행정안전부 보조금24 Open API에서 실시간으로 조회한 실제 정부·지자체 공공서비스 정보입니다.
시민의 상황과 대조하여 어르신이 이해하기 쉬운 친절한 구어체 요약으로 다듬어 주세요.

[시민의 민원 상황]
${userSummaryText}

[보조금24 실시간 조회 결과 (최대 3건)]
${JSON.stringify(gov24Services, null, 2)}

[기존 기본 구비서류 참고]
${JSON.stringify(baseRequiredDocs.map((d) => d.name))}

${DOCUMENT_ISSUANCE_REFERENCE}

[정리 지침]
1. benefits 배열은 보조금24 조회 결과의 실제 서비스명(name)과 소관기관명·전화문의(contactOrg)를 그대로 살리되, summary는 어르신이 한눈에 이해할 수 있는 쉬운 한국어 1~2문장으로 다듬어 주세요.
2. requiredDocuments 배열은 보조금24 상세 API의 실제 구비서류(requiredDocumentsList)를 우선 반영하되, 비어 있으면 기존 기본 구비서류를 유지하고 각 서류를 어디서 뽑을 수 있는지(whereToGet, onlinePortalName, onlineUrl) 쉽게 안내해 주세요.`;

  try {
    const text = await generateText('summarize', [
      { role: 'user', parts: [{ text: prompt }] },
    ]);

    if (!text) return null;
    const parsed = JSON.parse(text) as {
      benefits?: BenefitItem[];
      requiredDocuments?: RequiredDocumentGuide[];
    };

    const summarizedBenefits = normalizeBenefits(parsed.benefits);
    const summarizedDocs = normalizeRequiredDocuments(parsed.requiredDocuments);

    if (summarizedBenefits.length === 0) return null;

    return {
      benefits: summarizedBenefits.slice(0, 3),
      requiredDocuments:
        summarizedDocs.length > 0 ? summarizedDocs : baseRequiredDocs,
    };
  } catch {
    return null;
  }
}

export async function analyzeComplaintConversation(
  history: ChatMessage[],
  forceGenerateDocument = false,
): Promise<GeminiAnalysisResult> {
  const contents = history.map((msg) => ({
    role: msg.role === 'user' ? ('user' as const) : ('model' as const),
    parts: [{ text: msg.text }],
  }));

  if (forceGenerateDocument) {
    contents.push({
      role: 'user',
      parts: [
        {
          text: '지금까지 말씀드린 내용을 바탕으로 추가 질문 없이 즉시 공식 민원 신청서, 보조금24 검색 키워드(searchKeywords), 제출 필요 서류 및 발급처 안내(requiredDocuments), 연관 추천 혜택을 완성해 주세요. (status를 반드시 "ready"로 반환)',
        },
      ],
    });
  }

  try {
    // 1단계: Gemini 의도 분석, 공문서 작성 및 보조금24 검색 키워드 추출
    const rawText = await generateText('analyze', contents);

    if (!rawText) {
      throw new Error('AI 응답이 비어 있습니다. 잠시 후 다시 시도해 주세요.');
    }

    const parsed = JSON.parse(rawText) as GeminiAnalysisResult;
    const isReady = parsed.status === 'ready';
    const searchKeywords = Array.isArray(parsed.searchKeywords)
      ? parsed.searchKeywords
          .map((k) => (typeof k === 'string' ? k.trim() : ''))
          .filter((k) => k.length >= 2)
          .slice(0, 2)
      : [];

    let finalRequiredDocs = normalizeRequiredDocuments(parsed.requiredDocuments);
    let finalBenefits = normalizeBenefits(parsed.benefits);
    let benefitSource: BenefitDataSource = 'local';

    // 2단계: 서류 준비 완료 시 추출된 키워드로 보조금24 Open API 실시간 조회 -> 쉬운 요약 반영
    if (isReady) {
      const combinedUserText = history
        .filter((m) => m.role === 'user')
        .map((m) => m.text)
        .join(' ');

      const gov24Lookup = await fetchGov24ServicesWithFallback(
        searchKeywords,
        `${combinedUserText} ${parsed.document?.title ?? ''}`,
        parsed.document?.department,
      );

      if (gov24Lookup.source === 'gov24' && gov24Lookup.services.length > 0) {
        benefitSource = 'gov24';

        // Gemini 2차 쉬운 요약 시도 (실패 시 보조금24 원본 데이터 직접 매핑)
        const summarized = await summarizeGov24ForCitizen(
          combinedUserText || parsed.document?.title || '',
          gov24Lookup.services,
          finalRequiredDocs,
        );

        if (summarized) {
          finalBenefits = summarized.benefits;
          finalRequiredDocs = summarized.requiredDocuments;
        } else {
          finalBenefits = mapGov24ToBenefitItems(gov24Lookup.services);
          const gov24Docs = mapGov24ToRequiredDocumentGuides(
            gov24Lookup.services,
          );
          if (gov24Docs.length > 0) {
            finalRequiredDocs = gov24Docs;
          }
        }
      } else {
        benefitSource = 'local';
      }
    }

    return {
      status: isReady ? 'ready' : 'need_more_info',
      assistantReply:
        parsed.assistantReply ||
        '내용을 확인했습니다. 추가로 알려주실 사항이 있으신가요?',
      suggestedQuickReplies: Array.isArray(parsed.suggestedQuickReplies)
        ? parsed.suggestedQuickReplies
        : [],
      searchKeywords,
      benefitSource,
      document: {
        title: parsed.document?.title ?? '',
        department: parsed.document?.department ?? '',
        location: parsed.document?.location ?? '',
        content: parsed.document?.content ?? '',
      },
      requiredDocuments: finalRequiredDocs,
      benefits: finalBenefits,
    };
  } catch (err: unknown) {
    if (err instanceof AiNotConfiguredError) {
      throw err;
    }

    const message = err instanceof Error ? err.message : String(err);
    if (
      message.includes('429') ||
      message.includes('RESOURCE_EXHAUSTED') ||
      message.includes('quota')
    ) {
      throw new Error(
        '현재 API 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.',
      );
    }
    if (
      message.includes('404') ||
      message.includes('NOT_FOUND') ||
      message.includes('no longer available')
    ) {
      throw new Error(
        SERVICE_SETUP_MESSAGE,
      );
    }
    if (
      message.includes('Failed to fetch') ||
      message.includes('NetworkError')
    ) {
      throw new Error(
        '인터넷 연결을 확인할 수 없습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.',
      );
    }

    throw new Error(
      'AI 민원 분석 중 일시적인 오류가 발생했습니다. 잠시 후 다시 말씀해 주세요.',
    );
  }
}
