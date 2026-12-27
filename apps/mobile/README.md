# Worky Mobile · 갤럭시 개발 빌드

Android 9 이상과 최신 Android System WebView를 대상으로 한다. 이 폴더의 앱은 Android의 WebView와 Java 기기 기능을 사용한다. 기존 데스크톱 UI를 바꾸지 않고, 테마와 로고는 데스크톱 저장소에서 빌드할 때 가져온다.

## 이 PC에서 바로 실행하기

1. 갤럭시에서 `dist/Worky-Galaxy-debug.apk`를 연다. **예시 대화 둘러보기**는 계정 없이 동작하며 실제 PC에 요청을 보내지 않는다.
2. PC에서 `Start-Worky-Mobile.cmd`를 실행한다. 브라우저 또는 이미 구성한 사설 HTTPS 연결은 **1**, USB로 연결한 갤럭시 한 대는 **2**를 고른다. 기본 작업 대상은 이 Worky 저장소와 연결된 Git 워크트리다.
3. USB는 개발자 옵션의 USB 디버깅을 켜고 신뢰하는 PC의 연결을 허용해야 한다. **2**는 `adb -d reverse tcp:7463 tcp:7463`을 설정한다. 앱 주소를 `http://127.0.0.1:7463` 그대로 둔다. 이 PC에 임시로 준비한 [Android 플랫폼 도구](https://developer.android.com/tools/releases/platform-tools)가 없어지면 PATH의 adb를 사용한다.
4. 앱에 PC 터미널의 **일회용 코드**를 입력한다. 5분 안에 한 번만 쓸 수 있다. 기기를 더 연결하려면 PC에서 Enter를 눌러 새 코드를 받는다. 같은 브리지를 PC 브라우저에서 사용할 때도 새 코드가 필요하다.
5. 새 대화 버튼에서 워크트리와 에이전트를 고른다. PC에 로그인한 계정과 해당 서비스 사용량이 적용된다. 실제 전송 전에 모델, 생각 수준, 첨부 파일과 승인 범위를 확인한다.
6. PC에서 `revoke`를 입력하면 모든 연결의 권한을 해제한다. Ctrl+C로 브리지를 종료하면 이 실행기가 시작한 데몬도 끝난다. 종료 전 작업을 마친다. USB 디버깅이 더 필요 없으면 끈다.

USB 없이 연결하려면 별도로 구성한 사설 HTTPS 역방향 프록시에서 루프백의 7463 포트로 연결한다. 예를 들어 [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve)를 사용할 수 있다. 앱에는 인증서가 유효한 HTTPS 원점만 입력한다. 평문 LAN, 공용 인터넷 포트 개방, 인증서 검증 생략은 지원하지 않는다.

**연결한 기기는 PC에서 사용자 권한으로 명령을 실행할 수 있다.** 신뢰하는 본인 기기에만 코드를 전달한다. 작업 폴더 선택은 보안 격리가 아니다. 브리지는 127.0.0.1에서만 수신한다. 기기 자격은 앱에서 Android Keystore로 보호하고, 서버 재시작 시 무효화한다. PC 쪽 대화와 명령 기록은 사용자 홈의 `.worky-mobile`에 평문으로 남는다. 첨부 사진 원본과 미전송 초안, 예약 대기열은 이 파일에 저장하지 않는다. 에이전트 자체 기록은 각 제공자 설정을 따른다.

## 어디서 무엇을 할 수 있나

- 상단 제목으로 대화를 전환한다. 목록은 검색, 즐겨찾기, 미확인 표시, 프로젝트 묶기와 상태 필터를 제공한다. 연결된 PC 정보는 설정에 둔다.
- 메시지 아래에서 모델과 생각 수준을 선택한다. 진행 중 즉시 지시는 실행 중인 모델과 수준을 유지한다. 별도 수준을 적용하려면 다음 메시지를 예약한다. 성공한 작업 뒤 PC에서 순서대로 실행하며 실패하거나 중지하면 남은 예약을 취소한다.
- `+`로 사진 한 장, 파일 경로 또는 코드 한 줄을 추가한다. 마이크는 시스템 음성 입력을 호출해 초안에 삽입한다. 전송은 별도 버튼이다. `/`로 파일, 변경, 모델, 생각 수준, 터미널, 새 대화, 리뷰 메뉴를 연다.
- 워크트리 변경은 HEAD와 현재 디스크 간 비교다. 공유 워크트리의 다른 세션이 바꾼 파일도 보인다. 편집과 커밋은 제공하지 않는다. 신규 파일은 ‘신규’로 표시하며, 텍스트 미리보기는 512 KB까지다.
- 에이전트의 각 작업 단계와 출력은 명령 기록에서 확인한다. **프로젝트 → 브랜치 → 워크트리 터미널**에서는 기존 workyd 세션에 연결하거나 셸을 연다. 입력을 전송한 다음 실행하려면 Enter를 누른다. 뒤로 가기는 프로세스를 유지한다. 화면 확대와 축소는 PC의 터미널 크기를 바꾸지 않는다.
- 기존 데스크톱 PTY는 터미널에서만 직접 제어한다. 구조화된 메시지 이력과 승인, 생각 수준은 이 브리지에서 생성한 대화에 제공한다. 브리지 재시작 후 저장한 대화를 이어갈 때 제공자 세션이 삭제되었거나 계정이 달라졌다면 새 대화를 선택한다.
- 설정에서 Graphite, Neutral, Charcoal, Light를 선택한다. 창 폭 800 CSS px 이상이면 목록과 상세가 함께 열린다. Galaxy Fold 및 DeX는 창 폭을 기준으로 동작한다.
- 알림은 기본 꺼짐이다. 기기에서 알림을 허용하고 설정에서 켜면, 앱이 감지한 실행 중 작업에 한해 Android 포그라운드 서비스가 PC 상태를 5초 간격으로 확인한다. 연결이 반복해서 실패하거나 활성 작업이 없으면 종료한다. 집계 변화 기반이라 짧은 작업이나 동시에 시작·종료되는 작업은 놓칠 수 있다. 위젯은 마지막 집계와 시각을 표시한다. Android 16에서 [실시간 알림 승격](https://developer.android.com/develop/ui/views/notifications/live-update)을 요청한다. One UI의 Now Bar 노출은 기기 판단에 따른다.

## 제공자별 범위

| 연결 | 생각 수준 | 진행 중 지시와 승인 |
|---|---|---|
| [Codex App Server](https://developers.openai.com/codex/app-server/) | 설치된 CLI 0.106의 입력 형식과 실제 모델이 공통으로 지원하는 값 | 즉시 지시, 예약, 중지, 승인 및 질문. 허용된 경우 세션 범위 승인 |
| [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/typescript) | SDK 모델 목록의 지원 단계. [모델별 범위](https://code.claude.com/docs/en/model-config)에 따라 다름 | 예약, 중지, 도구 요청별 승인과 거절 |
| [Gemini CLI 0.74.1](https://geminicli.com/docs/cli/acp-mode/) | ACP에서 조절 항목을 제공하지 않으면 모델 기본값 | 예약, 중지, 일회 승인 및 거절. [계정 지원 범위](https://github.com/google-gemini/gemini-cli) 확인 |
| [Antigravity CLI](https://antigravity.google/docs/ide/extensions/acp/) | ACP가 제공하는 모델 및 thought_level 선택지를 적용 | 예약, 중지, 일회 승인 및 거절. PC에 별도 agy 실행 파일과 인증 필요 |

Codex는 PC의 codex CLI, Claude는 선택 의존성인 공식 SDK, Gemini는 선택 의존성인 공식 CLI, Antigravity는 agy CLI를 사용한다. 실행 파일 경로를 지정할 때는 `WORKY_CODEX`, `WORKY_GEMINI`, `WORKY_AGY` 환경 변수에 실행 파일 또는 Node 진입점의 절대 경로를 지정한다. 기존 Antigravity IDE의 실행 명령과 agy는 다르다.

## 빌드 및 테스트

Windows, Node 22.19 이상, Git, pnpm, Android SDK 플랫폼 36 및 Build Tools 36.0.0, JDK 21 기준이다. 저장소 루트에서 PowerShell로 실행한다.

```powershell
pnpm --filter @worky/mobile install --frozen-lockfile
pnpm --filter @worky/mobile build
Push-Location daemon
go build -o ../apps/mobile/dist/workyd.exe ./cmd/workyd
Pop-Location
pnpm --filter @worky/mobile test
& ./apps/mobile/android/build.ps1 -Sdk $env:ANDROID_HOME -Jdk $env:JAVA_HOME
```

Go 1.26 이상이 필요하다. 데몬 실행 파일이 없으면 실제 PTY 테스트 한 개를 건너뛴다. Android 스크립트는 디버그 키를 사용자 홈의 `.android/worky-debug.keystore`에 생성하고 APK 서명을 검증한다. 배포용 키로 사용하지 않는다. PC에서 브리지만 따로 실행하려면 `node --experimental-strip-types apps/mobile/server/host.mjs .`를 사용한다. 저장소 경로를 여러 개 넘길 수 있다. 따로 실행한 데몬과 통신할 때는 `WORKY_TOKEN_FILE`에 해당 데몬의 토큰 파일 경로를 지정한다.

실제 유료 모델 호출 없이 검증한 범위는 Android 16 에뮬레이터의 APK 설치·페어링, UI 입력, PC의 Codex 및 Claude 모델 목록, Gemini ACP 초기화, 임시 workyd 세션, 모의 승인과 예약이다. 갤럭시 실기기, 삼성 키보드, 실시간 알림 노출, 각 제공자의 실제 작업 완료와 승인 왕복은 추가 검증이 필요하다.
