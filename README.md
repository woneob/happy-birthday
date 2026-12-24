# Happy birthday

생일 케이크에 초를 켜고 입으로 불어 끄는 3D 시뮬레이션입니다.

[**https://birthday.no1.md**](https://birthday.no1.md)

## 즐기는 방법

1. **시작하기**를 누르고 마이크 사용을 허용합니다. 마이크는 촛불을 끄는 데만 쓰이며, 소리는 녹음하거나 전송하지 않습니다.
2. 성냥갑을 밀어 열고 성냥을 뽑아 옆 마찰면에 빠르게 그어 불을 붙입니다.
3. 초 심지에 대면 불이 붙습니다. 불붙은 초를 뽑아 다른 초에 옮겨 붙일 수도 있습니다.
4. 벽의 스위치로 방 불을 끄면 생일 축하 노래와 불꽃놀이가 시작됩니다.
5. 노래가 끝나면 휴대폰에 대고 후 붑니다. 마이크를 쓸 수 없으면 버튼을 꾹 눌러 붑니다.

## 설정과 공유

하단 설정 버튼에서 케이크 종류, 생일자 이름, 초 개수, 음악을 고를 수 있습니다. 설정한 내용은 URL에 반영되므로, 공유하기로 보내면 받는 사람도 같은 설정으로 볼 수 있습니다.

| 항목 | 설명 | 쓸 수 있는 값 | 기본값 |
| --- | --- | --- | --- |
| `to` | 이름 | 10글자까지 | 없음 |
| `age` | 나이 (긴 초 10살, 짧은 초 1살) | `1`~`99` | `32` |
| `cake` | 케이크 | `strawberry`, `chocolate`, `strawberry-full`, `banana`, `matcha`, `blueberry`, `red-velvet` | `strawberry` |
| `song` | 음악 | `saavane`, `maksymmalko`, `leberch`, `andriig`, `none` | `saavane` |

예: `https://birthday.no1.md/?to=수아&age=7&cake=chocolate`

## 개발

Astro로 만든 정적 페이지이고, 3D는 three.js로 그립니다. Node.js 22.12 이상과 pnpm이 필요합니다.

```sh
pnpm install
pnpm dev        # http://localhost:4322 (이미 쓰는 중이면 다음 빈 포트)
```

| 명령 | 하는 일 |
| --- | --- |
| `pnpm dev:phone` | `pnpm dev` 앞에 HTTPS(4323)를 띄웁니다. 같은 와이파이의 휴대폰에서 마이크를 시험할 때 쓰며, 자체 서명 인증서라 경고가 뜹니다. |
| `pnpm test` | 이름 부르기, URL 설정, 입김 감지를 시험합니다. |
| `pnpm build` | `dist`에 배포용 파일을 만듭니다. |
| `pnpm bake` | `public/textures`의 질감 이미지를 다시 만듭니다. |

- 화면과 스타일, 검색과 공유 미리보기 문구: `src/pages/index.astro`
- 공유 미리보기 그림: `public/og.jpg` (1200×630)
- 동작의 시작점: `src/lib/main.js`
- 케이크와 음악 목록: `src/lib/catalog.js`

## 음원

[Pixabay](https://pixabay.com/music/)에서 제공하는 Saavane, MaksymMalko, Leberch, AndriiG의 곡입니다.
