# 목지키미 🌱

AI 자세 감지와 공동 뽀모도로를 연결하기 위한 **로컬 프론트엔드 첫 버전**입니다.
현재는 React + TypeScript + Vite + Tailwind CSS로 화면과 브라우저 전용 타이머를 구현했습니다.

## 실행

Node.js 24 LTS와 npm을 권장합니다. 터미널에서 **이 README가 있는 폴더**로 이동하세요.

```powershell
cd "C:\project\mokjikimi"
npm install
npm run dev
```

터미널에 표시되는 주소(기본 `http://127.0.0.1:5173`)를 브라우저에서 엽니다.
다른 컴퓨터에서는 프로젝트 폴더 경로만 바꿔 주세요. 현재 컴퓨터에는 패키지가 설치되어 있습니다.
서버 종료는 실행 중인 터미널에서 `Ctrl+C`입니다.

```sh
npm test           # 서비스·타이머·화면 테스트
npm run build      # TypeScript 검사 + dist 생성
npm run preview    # 빌드 결과 미리보기
npm run test:e2e   # 설치된 Google Chrome에서 실제 브라우저 테스트
```

브라우저 테스트 전 `npm run build`가 필요합니다. Chrome이 없는 환경은
`npx playwright install chromium` 후 `playwright.config.ts`의 `channel: 'chrome'`을 제거하면 됩니다.
테스트 스크린샷은 프로젝트 안 `test-results/screenshots/`에 저장되며 배포 파일에 포함되지 않습니다.

## 사용해 보기

1. 닉네임과 방 이름을 입력하고 **스터디룸 만들기**를 누릅니다.
2. 또는 **데모 코드 사용** → 닉네임 입력 → **스터디룸 입장하기**를 누릅니다. 샘플 코드는 `STUDY1`입니다.
3. 집중 25분·휴식 5분 중 하나를 선택하고 시작·일시정지·이어하기·초기화를 사용합니다.
4. 종료 시 화면에 안내가 표시됩니다. 다음 모드는 직접 선택하며 자동 시작하지 않습니다.
5. **방 나가기**로 대기실에 돌아옵니다. 닉네임은 유지됩니다. 생성한 코드는 같은 페이지에서 재입장할 수 있습니다.

입력 앞뒤 공백은 제거합니다. 닉네임은 1~12자, 방 이름은 1~30자, 코드는 영문·숫자 6자리입니다.
소문자 코드도 사용할 수 있습니다. 형식이 맞아도 없는 방이면 오류를 안내합니다.

## 데모 범위

- 방 데이터는 메모리에만 저장합니다. **새로고침·다른 탭·다른 기기와 공유되지 않습니다.** 새로고침하면 생성한 방과 타이머가 초기화됩니다.
- 방 코드는 초대 링크가 아닙니다. `STUDY1` 또는 이 페이지에서 만든 코드만 입장할 수 있습니다.
- 타이머는 내 브라우저 전용입니다. 다른 사용자와 동기화되지 않습니다.
- 세 참여자와 상태는 고정 샘플입니다. 각 카드에 **샘플 / 데모 참여자**를 표시합니다.
- 내 상태는 타이머 실행 시 집중 중·휴식 중으로 바뀌며, 멈춘 상태에서는 준비 중으로 표시합니다.
- 자세와 스냅샷은 **연결 예정**입니다. 카메라 권한을 요청하거나 사진·영상을 전송하지 않습니다.
- 로그인, Firebase, MediaPipe, 필터, 통계, OpenAI API, 배포는 구현하지 않았습니다.

## 핵심 파일

| 파일 | 역할 |
| --- | --- |
| `src/main.tsx` | React 진입점과 공통 스타일 로딩 |
| `src/App.tsx` | 현재 방·닉네임 상태, 대기실 ↔ 스터디룸 이동 |
| `src/pages/Lobby.tsx` | 방 생성·입장 폼, 오류 표시, 키보드 탭 전환 |
| `src/pages/StudyRoom.tsx` | 방 정보, 타이머와 참여자 화면 조합 |
| `src/hooks/usePomodoro.ts` | 타이머 상태와 시작·중지·초기화·모드 변경 로직 |
| `src/components/TimerPanel.tsx` | 타이머 표시·진행 원·버튼·종료 안내 |
| `src/components/ParticipantCard.tsx` | 프로필·자세 상태·스냅샷 영역 |
| `src/services/roomService.ts` | 방 생성·조회·입력 검증, 메모리 저장 구현 |
| `src/data/sampleData.ts` | `STUDY1` 방과 샘플 참여자 데이터 |
| `src/types.ts` | Room, Participant, RoomService 등 공유 타입 |
| `src/styles.css` | Tailwind 설정과 반응형 UI 스타일 |
| `src/**/*.test.ts(x)` | 서비스·타이머·React 화면 테스트 |
| `tests/study-room.spec.ts` | Chrome에서 사용자 흐름·타이머·화면 너비 검증 |

학습 순서: `App.tsx` → `Lobby.tsx` → `roomService.ts` → `StudyRoom.tsx` → `usePomodoro.ts`를 추천합니다.
라우터·전역 상태 관리 라이브러리 없이 React state와 props로 구성했습니다.

## 팀원 기능 연결 위치

### Firebase — 김재호

`src/types.ts`의 `RoomService` 계약을 구현하고, `src/services/roomService.ts`의
`roomService` export를 Firebase 어댑터로 교체합니다.

```ts
interface RoomService {
  createRoom(name: string): Promise<Room>
  joinRoom(code: string): Promise<Room>
}
```

UI는 이미 비동기 요청·처리 중 버튼 비활성화·오류 안내를 처리합니다.
실제 구현에서는 인증 사용자와 방 멤버십 생성/입장을 서비스 내부에서 처리해야 합니다.
현재 형식 검증은 프론트엔드 편의 기능이므로 Firestore 보안 규칙과 서버 검증을 대체하지 않습니다.

실시간 참여자는 별도 구독 훅에서 받아 `StudyRoom.tsx`의 `sampleParticipants` 대신 전달합니다.
나갈 때 구독 해제와 멤버십 종료 처리를 연결하세요. 현재 `onLeave`는 로컬 화면만 전환합니다.
공동 타이머는 로컬 `usePomodoro` 대신 방의 종료 시각과 실행 상태를 구독하는 훅으로 연결하되,
`TimerPanel`이 사용하는 반환값(`mode`, `remainingSeconds`, `isRunning` 등)을 유지하면 화면을 재사용할 수 있습니다.
서버 시간 보정, 조작 권한, 인증과 방 접근 규칙은 실시간 버전에서 추가해야 합니다.

### 자세 감지·스냅샷 — 안정민

`StudyRoom.tsx`의 `me` 객체에 자세 감지 훅의 결과를 전달하세요.

```ts
posture: 'disconnected' | 'good' | 'poor'
snapshotUrl?: string
```

`ParticipantCard.tsx`는 이미 위 값을 받아 자세 문구와 이미지를 표시합니다.
카메라 권한, MediaPipe 수명 관리, 필터와 스냅샷 생성은 별도 훅/모듈에서 처리하세요.
사용자 동의 이후 시작하고 방을 나갈 때 스트림과 생성한 object URL을 정리해야 합니다.
영상 전체 공유 대신 허용된 상태와 스냅샷만 서비스 계층에 전달하는 구조로 확장할 수 있습니다.

## 검증과 타이머 설계

초를 하나씩 빼는 방식 대신 종료 시각에서 현재 시각을 빼서 계산합니다.
250ms 간격으로 화면을 갱신하고, 탭 복귀 시에도 시간을 확인합니다.
남은 시간은 0 이상으로 제한하고, 연속 시작 요청은 무시합니다.
일시정지는 밀리초 단위의 남은 시간을 보존하며, 모드 전환·초기화·화면 해제 시 실행 작업을 정리합니다.
브라우저가 정지된 동안에는 알림을 띄우지 못하며, 다시 실행될 때 완료 상태를 반영합니다.

서비스/React 테스트 10개와 Chrome 테스트 5개로 다음을 확인했습니다.

- 빈 값·초과 길이·잘못된 코드·존재하지 않는 방 검증
- 생성 → 나가기 → 코드 재입장, 키보드 제출·탭 이동
- 시작·일시정지·재개·초기화·모드 전환·종료·재시작
- 중복 시작 방지, 음수 방지, 지연 콜백 보정, 화면 해제 시 정리
- 320px·390px·1440px 너비와 긴 한국어 이름에서 가로 넘침 없음
- TypeScript 검사 및 프로덕션 빌드

환경: Windows, Node 24, 설치된 Google Chrome. 모바일 실기기와 다른 브라우저 검증은 별도로 필요합니다.

설정 참고: [Vite 공식 가이드](https://vite.dev/guide/), [Tailwind CSS Vite 연동](https://tailwindcss.com/docs/installation/using-vite).

