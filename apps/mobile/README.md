# Worky Mobile · 갤럭시 및 iPhone 개발 빌드

iPhone은 [iOS 프로젝트와 빌드 안내](ios/README.md)를 참조한다. 두 앱은 대화·터미널 화면과 PC의 기기 등록 절차를 공유한다. 아래 설치 및 USB 개발 절차는 갤럭시용이다.

Android 9 이상과 최신 Android System WebView를 대상으로 한다. Android 앱은 WebView와 Java 기기 기능을 사용한다. 데스크톱 사이드바에서 모바일 연결을 관리하며 두 앱이 테마와 로고를 공유한다.

## 갤럭시 연결

1. PC와 폰을 같은 사설 네트워크에 연결한다. 갤럭시에 `dist/Worky-Galaxy-debug.apk`를 설치한다.
2. Windows 개발 빌드는 `Start-Worky-Desktop.cmd`를 실행한다. 이 저장소에서 빌드한 workyd가 없으면 아래 빌드 절차를 먼저 진행한다. 실행기는 기존 데몬을 재사용하고, 없으면 시작한다. 데스크톱을 닫아도 workyd는 기존 터미널을 위해 남는다. 이미 workyd를 쓰는 환경에서는 새 데스크톱 앱을 바로 열어도 된다.
3. Worky에 로컬 Git 프로젝트를 추가하고 사이드바 아래 휴대폰 아이콘 또는 **+ → 모바일 연결**을 연다. 프로젝트를 선택하고 스위치를 켠다. 앱이 직접 브리지를 실행한다. 같은 네트워크에서 PC의 TCP 7464에 접근할 수 있어야 한다. 공유기에서 이 포트를 인터넷에 열지 않는다.
4. **기기 추가 · QR 코드 표시**를 누르고 갤럭시의 **QR 코드 스캔**으로 읽는다. 카메라를 쓸 수 없으면 **연결 링크 복사** 후 휴대폰에서 **연결 링크 붙여넣기**를 선택한다. 링크는 5분간 한 번만 유효하며 새로 발급하거나 폐기하면 기존 링크는 무효다. 링크와 QR을 다른 사람에게 공유하지 않는다.
5. 이후에는 두 앱을 열면 다시 연결된다. PC가 절전 또는 종료 상태이거나 Worky를 닫으면 연결이 끊긴다. 데스크톱의 모바일 연결 스위치를 끄면 서비스가 중지되며 진행 중인 모바일 작업이 중단될 수 있다. 기기 등록은 유지된다. 등록된 기기의 **해제 → 권한 해제**를 누르면 해당 기기의 후속 요청을 거부한다. 이미 시작한 명령은 별도로 중지한다.
6. 휴대폰의 설정에서 직접 연결 또는 Relay 상태를 확인한다. 폰은 한 대의 PC를 저장한다. PC가 바뀌면 기존 연결을 해제하고 다시 등록한다. 연결할 수 없는 상태에서 휴대폰만 초기화했다면 PC에서도 기기 권한을 해제한다.

**등록된 기기는 PC 사용자 권한으로 명령을 실행할 수 있다.** 프로젝트 선택은 접근 권한 격리가 아니다. 브리지는 PC별 TLS 인증서를 사용하며 폰이 등록할 때 받은 인증서 지문을 검사한다. PC의 `~/.worky-mobile/desktop`에는 인증서 개인 키, Relay 설정과 등록 키, 기기 토큰의 해시, 프로젝트별 대화 기록이 저장된다. 이 폴더를 공유하지 않는다. 휴대폰은 인증 토큰을 Android Keystore를 이용해 암호화한다. 인증서가 만료되거나 PC를 다시 설치하면 새 인증서로 기기를 재등록해야 한다. 미전송 초안과 대기열은 브리지 재시작 시 사라진다.

<details>
<summary>PC와 갤럭시 연결 화면 보기</summary>

테스트 데이터로 촬영한 화면이다. 아래 QR 코드는 예시용이다. 실제 연결에는 본인 PC에서 새로 발급한 코드를 사용한다.

![데스크톱에서 QR 발급과 등록 기기 관리](docs/desktop-pairing.png)

![갤럭시에서 QR 스캔, 링크 붙여넣기, 직접 연결 선택](docs/galaxy-pairing.png)

</details>

## 외부 네트워크에서 연결

같은 LAN에서는 별도 서버가 필요 없다. 폰과 PC가 같은 Tailscale 네트워크에 있으면 QR에 포함된 사설 IPv4 경로도 시도한다. 공유 Relay 서비스는 포함하지 않는다. 직접 운영하려면 [Relay 설치 문서](./RELAY.ko.md)를 따른다. 연결 정보는 동기화할 때 갱신된다. PC 주소가 바뀌고 저장한 모든 경로가 끊겼다면 같은 네트워크에서 다시 등록한다.

## 기존 USB 및 HTTPS 개발 모드

`Start-Worky-Mobile.cmd`는 별도 루프백 서버를 여는 개발 도구다. USB 디버깅을 승인한 기기 한 대에서 2번을 선택하면 `adb reverse tcp:7463 tcp:7463`을 사용한다. 폰의 **직접 연결 · 고급 설정**에서 기본 주소와 PC에 표시된 코드를 입력한다. 1번은 PC 브라우저나 직접 구성한 사설 HTTPS 프록시에 사용한다. 이 개발 모드의 등록은 서버 재시작 때 만료되고 PC 콘솔에서 `revoke`로 모두 취소할 수 있다. QR 모드와 등록 및 대화 기록을 공유하지 않는다.

## 어디서 무엇을 할 수 있나

- 상단 제목으로 대화를 전환한다. 목록은 검색, 즐겨찾기, 미확인 표시, 프로젝트 묶기와 상태 필터를 제공한다. 연결된 PC 정보는 설정에 둔다.
- 메시지 아래에서 모델과 생각 수준을 선택한다. 진행 중 즉시 지시는 실행 중인 모델과 수준을 유지한다. 별도 수준을 적용하려면 다음 메시지를 예약한다. 성공한 작업 뒤 PC에서 순서대로 실행하며 실패하거나 중지하면 남은 예약을 취소한다.
- 응답이 끊기면 같은 화면에서 초안을 그대로 다시 전송할 수 있다. PC는 대화별로 최근 64건의 접수 ID를 기억해 같은 요청을 중복 실행하지 않는다. 앱을 새로 열거나 초안 내용을 바꾼 경우에는 대화와 예약 목록에서 접수 여부를 먼저 확인한다.
- PC 브리지를 다시 시작하면 대기 중이던 예약은 자동으로 실행되지 않는다. 중단 안내가 보이면 마지막 작업의 결과와 변경 파일을 확인한 뒤 필요한 요청만 다시 보낸다.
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
pnpm install --frozen-lockfile
pnpm --filter @worky/desktop tauri build --debug --no-bundle
pnpm --filter @worky/mobile build
Push-Location daemon
go build -o ../apps/mobile/dist/workyd.exe ./cmd/workyd
Pop-Location
pnpm --filter @worky/mobile test
& ./apps/mobile/android/build.ps1 -Sdk $env:ANDROID_HOME -Jdk $env:JAVA_HOME
Push-Location apps/mobile
node --experimental-strip-types test/phone.mjs
Pop-Location
```

Android QR 스캔은 ZXing Core 3.5.3을 사용한다. 첫 빌드에서 Maven Central의 JAR을 받아 SHA-256을 검사한다. JDK 21을 사용하면 위의 JVM 테스트로 실제 생성된 QR 디코딩과 PC 인증서 확인을 검증할 수 있다. 데스크톱 빌드 시 Node 실행 파일과 브리지를 리소스로 묶는다. 에이전트 CLI와 Git은 별도다. Windows 개발 실행기는 설치된 선택 의존성의 Claude와 Gemini 실행 파일도 찾아 사용한다.

Go 1.26 이상이 필요하다. 데몬 실행 파일이 없으면 실제 PTY 테스트 한 개를 건너뛴다. Android 스크립트는 디버그 키를 사용자 홈의 `.android/worky-debug.keystore`에 생성하고 APK 서명을 검증한다. 배포용 키로 사용하지 않는다. PC에서 브리지만 따로 실행하려면 `node --experimental-strip-types apps/mobile/server/host.mjs .`를 사용한다. 저장소 경로를 여러 개 넘길 수 있다. 따로 실행한 데몬과 통신할 때는 `WORKY_TOKEN_FILE`에 해당 데몬의 토큰 파일 경로를 지정한다.

기존 USB 개발 모드는 Android 16 에뮬레이터에서 확인했다. QR 모드는 JVM에서 ZXing 디코딩과 인증서 불일치 거부, 경로 전환 및 HTTPS 등록을 테스트했다. 로컬 Relay를 통해 등록한 기기가 같은 키로 직접 접속하는 테스트도 포함한다. 갤럭시 실기기 카메라, 공인 Relay와 이동통신망 전환, 삼성 키보드, 실시간 알림 노출, 각 제공자의 실제 작업 완료와 승인 왕복은 추가 검증이 필요하다.
