import civilServiceRaw from './civilServiceData.json' with { type: 'json' };

export interface CoreComplaintBenefit {
  name: string;
  eligibility: string;
  summary: string;
}

export interface CoreComplaintCatalogItem {
  id: string;
  category: '생활불편' | '복지지원' | '행정서류';
  title: string;
  department: string;
  keywords: string[];
  required_info_to_ask: string[];
  required_documents: string[];
  related_benefits: CoreComplaintBenefit[];
}

export const CORE_COMPLAINTS_CATALOG: CoreComplaintCatalogItem[] =
  civilServiceRaw as CoreComplaintCatalogItem[];

export interface QuickAccessComplaintCard {
  id: string;
  displayTitle: string;
  category: '생활불편' | '복지지원' | '행정서류';
  requiredDocsSummary: string;
  initialPromptText: string;
  subtitleQuestion: string;
  quickChoices: string[];
  catalogItem: CoreComplaintCatalogItem;
}

function findCatalogById(id: string): CoreComplaintCatalogItem {
  const found = CORE_COMPLAINTS_CATALOG.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Missing catalog item: ${id}`);
  }
  return found;
}

export const QUICK_ACCESS_COMPLAINTS: QuickAccessComplaintCard[] = [
  {
    id: 'env_trash',
    displayTitle: '길가 방치 쓰레기 신고',
    category: '생활불편',
    requiredDocsSummary: '없음 (현장 위치·사진)',
    initialPromptText: '길가에 방치된 쓰레기를 치워달라고 신고하고 싶습니다.',
    subtitleQuestion: '쓰레기가 놓인 위치와 종류를 선택하거나 말씀해 주세요.',
    quickChoices: [
      '집 앞 주택가 골목 · 생활쓰레기 방치',
      '주민센터 인근 도로변 · 대형폐기물 무단투기',
      '상가·공원 앞 길가 · 악취 및 불법투기 의심',
    ],
    catalogItem: findCatalogById('env_trash'),
  },
  {
    id: 'infra_light',
    displayTitle: '가로등·보안등 고장 신고',
    category: '생활불편',
    requiredDocsSummary: '없음 (위치·증상)',
    initialPromptText: '밤길 가로등·보안등이 고장 나서 수리를 요청하고 싶습니다.',
    subtitleQuestion: '가로등 위치와 고장 증상을 선택하거나 말씀해 주세요.',
    quickChoices: [
      '주택가 골목길 · 불이 완전히 꺼져 어두움',
      '큰길 횡단보도 앞 · 불빛이 계속 깜빡임',
      '공원·학교 주변 · 가로등 기둥·전구 파손',
    ],
    catalogItem: findCatalogById('infra_light'),
  },
  {
    id: 'welfare_energy',
    displayTitle: '에너지 바우처 난방비 지원',
    category: '복지지원',
    requiredDocsSummary: '신분증, 최근 공과금 고지서',
    initialPromptText: '겨울철 난방비 부담으로 에너지 바우처 지원을 신청하고 싶습니다.',
    subtitleQuestion: '해당하시는 가구 상황을 선택하거나 말씀해 주세요.',
    quickChoices: [
      '기초생활수급자 · 65세 이상 어르신 포함 가구',
      '기초생활수급자 · 장애인·영유아·임산부 포함 가구',
      '수급자 여부 확인 필요 · 난방비 지원 상담 희망',
    ],
    catalogItem: findCatalogById('welfare_energy'),
  },
  {
    id: 'welfare_basic',
    displayTitle: '기초생활수급자 상담·신청',
    category: '복지지원',
    requiredDocsSummary: '신분증, 통장 사본, 임대차계약서',
    initialPromptText: '생활이 어려워 국민기초생활보장 수급자 신청을 상담받고 싶습니다.',
    subtitleQuestion: '함께 사는 가구원 수와 소득 상황을 선택하거나 말씀해 주세요.',
    quickChoices: [
      '1인 가구 · 현재 근로소득 없음 (월세 거주)',
      '2~3인 가구 · 소득 감소로 생계 유지 어려움',
      '어르신·장애인 가구 · 수급 자격 및 급여 상담 희망',
    ],
    catalogItem: findCatalogById('welfare_basic'),
  },
  {
    id: 'admin_move',
    displayTitle: '전입신고 및 확정일자',
    category: '행정서류',
    requiredDocsSummary: '신분증, 임대차계약서 원본',
    initialPromptText: '이사하여 전입신고와 확정일자 부여를 신청하려고 합니다.',
    subtitleQuestion: '이사 날짜와 세대주 여부를 선택하거나 말씀해 주세요.',
    quickChoices: [
      '최근 이사 완료 · 본인 세대주 (확정일자 함께 신청)',
      '최근 이사 완료 · 기존 세대에 세대원으로 전입',
      '전입신고만 진행 (자가 또는 확정일자 불필요)',
    ],
    catalogItem: findCatalogById('admin_move'),
  },
  {
    id: 'admin_seal',
    displayTitle: '인감증명·본인서명 발급',
    category: '행정서류',
    requiredDocsSummary: '본인 신분증',
    initialPromptText: '인감증명서 또는 본인서명사실확인서를 발급받으려고 합니다.',
    subtitleQuestion: '본인 직접 방문 여부와 용도를 선택하거나 말씀해 주세요.',
    quickChoices: [
      '본인 직접 방문 · 부동산·금융기관 제출용',
      '본인 직접 방문 · 관공서·일반 제출용',
      '대리인 방문 예정 · 위임장 및 구비서류 안내 필요',
    ],
    catalogItem: findCatalogById('admin_seal'),
  },
];

export const DOCUMENT_ISSUANCE_REFERENCE = `
[서류별 발급·출력처 표준 안내 기준]
- 신분증 (주민등록증·운전면허증·여권·모바일 신분증): 본인 직접 지참 (분실 시 가까운 행정복지센터에서 임시신분증 발급 가능).
- 사회보장급여 신청서 / 금융정보 등 제공동의서: 관할 행정복지센터(동사무소) 창구에 비치되어 있으며, 온라인 '복지로(https://www.bokjiro.go.kr)'에서 신청서 작성 및 출력 가능. (금융정보 제공동의서는 가구원 전원 서명 필요)
- 에너지이용권 발급 신청서: 관할 행정복지센터(동사무소) 창구 비치 또는 '복지로(https://www.bokjiro.go.kr)'에서 온라인 신청·출력 가능.
- 전기·도시가스 요금 고지서: 자택 우편 지로 고지서, 문자·이메일 청구서, 또는 '한전ON(https://online.kepco.co.kr / 국번 없이 123)'·해당 도시가스사 홈페이지/앱에서 출력 가능.
- 임대차계약서: 계약 시 부동산 중개업소 또는 집주인에게 받은 계약서 원본 지참 (분실 시 계약 중개업소나 임대인에게 사본 재교부 요청). 전입신고 및 확정일자는 '정부24(https://www.gov.kr)' 또는 '인터넷등기소(https://www.iros.go.kr)'에서도 온라인 신청 가능.
- 급여 수령용 통장 사본: 거래 은행 영업점 방문 발급, 은행 모바일 앱에서 '통장사본 저장/인쇄', 또는 실물 통장 첫 면 복사.
- 위기 사유 증빙서류 (진단서·해고통지서·화재증명원 등):
  * 진단서/소견서: 진료받은 병원 원무과 발급
  * 해고통지서/이직확인서: 퇴사 직장 또는 '고용24(https://www.work24.go.kr)'에서 출력
  * 화재증명원: 관할 소방서 또는 '정부24(https://www.gov.kr)'에서 온라인 출력
- 위임장 (인감증명서 대리 발급): 가까운 행정복지센터(동사무소) 창구 비치 또는 '정부24(https://www.gov.kr)' 서식 다운로드 출력 (위임자 자필 작성 및 인감도장 날인 필수).
- 인감증명서 / 본인서명사실확인서: 전국 행정복지센터(동사무소)·구청 민원봉사과 방문 발급 (인감증명서는 일반용에 한해 '정부24(https://www.gov.kr)' 온라인 발급 가능, 본인서명사실확인서도 사전 승인 시 정부24 전자 발급 가능).
- 주민등록등·초본: 온라인 '정부24(https://www.gov.kr)'(무료 출력), 가까운 행정복지센터(동사무소) 창구, 또는 지하철역·구청·대형마트 내 무인민원발급기(지문 인식으로 신분증 없이 발급).
- 가족관계증명서: 온라인 '대법원 전자가족관계등록시스템(https://efamily.scourt.go.kr)'(무료 출력), 가까운 행정복지센터(동사무소) 창구, 또는 무인민원발급기(지문 인식).
- 현장 사진: 본인 스마트폰 카메라로 현장 상태(불법투기의 경우 차량번호·투기 행위 등) 촬영 후 첨부.
`.trim();
