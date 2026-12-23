import type {
  BenefitDataSource,
  BenefitItem,
  ComplaintDocument,
  EphemeralApplicantInfo,
  RequiredDocumentGuide,
} from '../types/complaint';

interface PrintableOfficialFormProps {
  document: ComplaintDocument | null;
  benefits: BenefitItem[];
  requiredDocuments?: RequiredDocumentGuide[];
  applicantInfo?: EphemeralApplicantInfo | null;
  confirmationPin?: string;
  benefitSource?: BenefitDataSource;
}

export function PrintableOfficialForm({
  document,
  benefits,
  requiredDocuments = [],
  applicantInfo,
  confirmationPin,
  benefitSource = 'local',
}: PrintableOfficialFormProps) {
  if (!document) return null;

  const today = new Date();
  const formattedSignatureDate = `${today.getFullYear()}년   ${
    today.getMonth() + 1
  }월   ${today.getDate()}일`;

  const displayName = applicantInfo?.name?.trim() || '';
  const displayPhone = applicantInfo?.phone?.trim() || '';
  const rrnFront = applicantInfo?.rrnFront?.trim() || '';
  const rrnBack = applicantInfo?.rrnBack?.trim() || '';

  const hasAnyRrn = Boolean(rrnFront || rrnBack);
  const displayRrn = hasAnyRrn
    ? `${rrnFront || '      '} - ${rrnBack || '       '}`
    : '';

  return (
    <div className="hidden print:block print-only-form bg-white text-black">
      {/* A4 관공서 공식 민원 신청서 외곽 테두리 */}
      <div className="border-[2px] border-black p-6">
        {/* 문서 상단 표기 */}
        <div className="flex items-start justify-between border-b-2 border-black pb-4 mb-5">
          <div>
            <p className="text-[11px] font-medium text-neutral-700">
              [민원 처리에 관한 법률 시행규칙 준용 서식 · 민원 EASY 자동 생성]
            </p>
            <h1 className="text-[26px] font-extrabold tracking-[0.35em] mt-2">
              민 원 신 청 서
            </h1>
          </div>

          <table className="border-collapse border border-black text-xs w-56">
            <tbody>
              <tr>
                <th className="border border-black bg-neutral-100 px-2.5 py-1.5 text-left font-bold w-20">
                  접수번호
                </th>
                <td className="border border-black px-2.5 py-1.5 font-bold">
                  {document.receiptNumber}
                </td>
              </tr>
              <tr>
                <th className="border border-black bg-neutral-100 px-2.5 py-1.5 text-left font-bold">
                  신청일시
                </th>
                <td className="border border-black px-2.5 py-1.5">
                  {document.submittedAt}
                </td>
              </tr>
              <tr>
                <th className="border border-black bg-neutral-100 px-2.5 py-1.5 text-left font-bold">
                  담당부서
                </th>
                <td className="border border-black px-2.5 py-1.5 font-bold">
                  {document.department || '담당 부서 배정 예정'}
                </td>
              </tr>
              {confirmationPin && (
                <tr>
                  <th className="border border-black bg-neutral-100 px-2.5 py-1.5 text-left font-bold">
                    확인번호
                  </th>
                  <td className="border border-black px-2.5 py-1.5 font-mono font-bold">
                    {confirmationPin} (진행상태 조회용)
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* 신청인 및 민원 기본 정보 표 */}
        <table className="w-full border-collapse border border-black text-[12.5px] mb-5">
          <tbody>
            <tr>
              <th className="border border-black bg-neutral-100 px-3 py-2.5 text-left font-bold w-[18%]">
                신청인 성명
              </th>
              <td className="border border-black px-3 py-2.5 w-[32%] font-semibold">
                {displayName || '\u00A0'}
              </td>
              <th className="border border-black bg-neutral-100 px-3 py-2.5 text-left font-bold w-[18%]">
                주민등록번호
              </th>
              <td className="border border-black px-3 py-2.5 w-[32%] font-mono font-semibold">
                {displayRrn || (
                  <span className="inline-block w-full text-center tracking-widest">
                    &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;-&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
                  </span>
                )}
              </td>
            </tr>
            <tr>
              <th className="border border-black bg-neutral-100 px-3 py-2.5 text-left font-bold">
                연 락 처
              </th>
              <td
                className="border border-black px-3 py-2.5 font-semibold"
                colSpan={3}
              >
                {displayPhone || '\u00A0'}
              </td>
            </tr>
            <tr>
              <th className="border border-black bg-neutral-100 px-3 py-2.5 text-left font-bold">
                발생 / 해당 위치
              </th>
              <td className="border border-black px-3 py-2.5" colSpan={3}>
                {document.location || '상세 위치 추후 확인'}
              </td>
            </tr>
            <tr>
              <th className="border border-black bg-neutral-100 px-3 py-2.5 text-left font-bold">
                민 원 제 목
              </th>
              <td
                className="border border-black px-3 py-2.5 font-bold text-[13.5px]"
                colSpan={3}
              >
                {document.title}
              </td>
            </tr>
            <tr>
              <th className="border border-black bg-neutral-100 px-3 py-3 text-left font-bold align-top">
                민 원 내 용
              </th>
              <td
                className="border border-black px-3.5 py-3.5 align-top leading-7 whitespace-pre-wrap"
                colSpan={3}
                style={{ minHeight: '165px', height: '165px' }}
              >
                {document.content}
              </td>
            </tr>
          </tbody>
        </table>

        {/* 신청 확인 및 서명란 */}
        <div className="print-avoid-break border border-black px-5 py-5 mb-5 text-center">
          <p className="text-[13px] font-medium mb-4">
            위와 같이 민원 사항의 접수 및 처리를 정중히 신청합니다.
          </p>
          <p className="text-[13px] font-bold mb-5">{formattedSignatureDate}</p>
          <div className="flex justify-end items-center gap-4 text-[13px] pr-4 mb-5">
            <span className="font-bold">신 청 인 :</span>
            <span className="inline-block min-w-28 border-b border-black text-center pb-0.5 font-semibold">
              {displayName || '\u00A0'}
            </span>
            <span className="text-neutral-700">(서명 또는 인)</span>
          </div>
          <p className="text-left text-[15px] font-extrabold tracking-wide pt-2 border-t border-dashed border-neutral-400">
            {document.department
              ? `${document.department}장 귀하 (관할 지방자치단체장 귀하)`
              : '관할 지방자치단체장 귀하'}
          </p>
        </div>

        {/* 하단 섹션 1: 방문/제출 시 챙겨야 할 구비서류 체크리스트 */}
        {requiredDocuments.length > 0 && (
          <div className="print-avoid-break mb-4">
            <h2 className="text-[13px] font-extrabold bg-neutral-100 border border-b-0 border-black px-3 py-1.5">
              [구비서류 체크리스트] 방문 · 제출 시 챙겨야 할 서류 및 발급처 안내
            </h2>
            <table className="w-full border-collapse border border-black text-[11px]">
              <thead>
                <tr className="bg-neutral-50">
                  <th className="border border-black px-2 py-1.5 text-left w-[28%]">
                    체크 / 서류명
                  </th>
                  <th className="border border-black px-2 py-1.5 text-left w-[46%]">
                    어디서 뽑을 수 있나요? (발급 · 출력처)
                  </th>
                  <th className="border border-black px-2 py-1.5 text-left w-[26%]">
                    준비 팁
                  </th>
                </tr>
              </thead>
              <tbody>
                {requiredDocuments.map((doc, idx) => (
                  <tr key={`${doc.name}-${idx}`}>
                    <td className="border border-black px-2 py-1.5 font-bold align-top">
                      ☐ {doc.name}
                      <div className="font-normal text-[10px] text-neutral-700 mt-0.5">
                        [{doc.requirement} · {doc.channelType}]
                      </div>
                    </td>
                    <td className="border border-black px-2 py-1.5 align-top leading-snug">
                      {doc.whereToGet}
                      {doc.onlinePortalName && (
                        <div className="text-[10px] text-neutral-700 mt-0.5">
                          온라인: {doc.onlinePortalName}
                          {doc.onlineUrl ? ` (${doc.onlineUrl})` : ''}
                        </div>
                      )}
                    </td>
                    <td className="border border-black px-2 py-1.5 align-top leading-snug">
                      {doc.tip || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 하단 섹션 2: 추천 복지 및 지원 혜택 요약 */}
        {benefits.length > 0 && (
          <div className="print-avoid-break">
            <h2 className="text-[13px] font-extrabold bg-neutral-100 border border-b-0 border-black px-3 py-1.5 flex items-center justify-between">
              <span>[참고] 민원인 맞춤 공공 지원 · 복지 혜택 안내 요약</span>
              <span className="text-[10px] font-normal">
                {benefitSource === 'gov24'
                  ? '출처: 행정안전부 보조금24 실시간 조회'
                  : '출처: 민원 EASY 기본 안내 데이터'}
              </span>
            </h2>
            <table className="w-full border-collapse border border-black text-[11px]">
              <thead>
                <tr className="bg-neutral-50">
                  <th className="border border-black px-2 py-1.5 text-left w-[22%]">
                    혜택명 (가능성)
                  </th>
                  <th className="border border-black px-2 py-1.5 text-left w-[36%]">
                    혜택 요약
                  </th>
                  <th className="border border-black px-2 py-1.5 text-left w-[22%]">
                    신청 시 필요 서류
                  </th>
                  <th className="border border-black px-2 py-1.5 text-left w-[20%]">
                    문의 기관
                  </th>
                </tr>
              </thead>
              <tbody>
                {benefits.map((b, idx) => (
                  <tr key={`${b.name}-${idx}`}>
                    <td className="border border-black px-2 py-1.5 font-bold align-top">
                      {b.name}
                      <div className="font-normal text-[10px] text-neutral-700 mt-0.5">
                        [수혜 가능성: {b.eligibility}]
                      </div>
                    </td>
                    <td className="border border-black px-2 py-1.5 align-top leading-snug">
                      {b.summary}
                    </td>
                    <td className="border border-black px-2 py-1.5 align-top leading-snug">
                      {b.requiredDocuments.join(', ') || '신분증'}
                    </td>
                    <td className="border border-black px-2 py-1.5 align-top leading-snug font-medium">
                      {b.contactOrg}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 문서 하단 바닥글 */}
        <div className="mt-4 pt-2 border-t border-neutral-300 flex items-center justify-between text-[10px] text-neutral-600">
          <span>발급 시스템: 민원 EASY (AI 음성 민원 자동 문서화 서비스)</span>
          <span>접수번호: {document.receiptNumber}</span>
        </div>
      </div>
    </div>
  );
}
