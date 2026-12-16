# LoRA 학습 설정 도우미

[사이트 열기](https://junyoung1201.github.io/hyperparameter/)

모델, 학습 목적, 이미지 수, GPU 메모리와 원본 해상도에 맞춰 첫 실험에 쓸 LoRA 설정을 제안합니다. 답변은 브라우저 메모리에서만 처리합니다. bf16을 지원하는 NVIDIA GPU를 기준으로 하며, 한 장 또는 여러 장을 사용하는 데이터 병렬 학습을 지원합니다.

## 실행과 배포

저장소 루트에서 `python3 -m http.server 8000`을 실행한 뒤 [로컬 페이지](http://localhost:8000/)를 엽니다. Node.js 24에서 `node --test`로 데이터와 계산 규칙을 검사할 수 있습니다. 별도 빌드 없이 GitHub Pages가 `main`의 루트를 배포합니다.

## 질문과 모델 편집

- [질문 목록](data/questions.json)의 배열 순서가 화면 순서입니다. 고유한 `id`, `title`, `type`을 지정하세요. `choice`와 `select`는 `options`에 선택지를 넣고, `number`에는 범위와 단위, 빠른 입력값을 지정합니다. 선택지의 `tip`은 결과에 자동으로 표시됩니다.
- 모델은 [학습 데이터](data/training.json)의 `models`에 추가합니다. 각 모델에 학습 도구와 출처, 목적별 `profiles`, VRAM별 `memory`를 지정합니다. 새 목적을 추가하면 모든 모델의 `profiles`에도 같은 ID를 추가하세요. `image`는 선택 사항입니다.
- 같은 계열은 `families`에 표시 이름과 이미지를 정의하고 각 모델의 `family`에 해당 ID를 적습니다. 첫 번째 소속 모델이 나타나는 자리에 접이식 그룹이 생깁니다. 모델별 추천값은 개별 항목에서 관리합니다.
- `memory`와 `dataset.batches`는 `from` 오름차순으로 작성합니다. 각 모델의 배치 크기는 GPU 한 장 기준입니다. GPU 목록과 VRAM 용량은 `gpu` 질문의 `options`에서 관리합니다. 새로운 질문이 계산식 자체를 바꾸는 경우 [추천 함수](recommend.js)도 수정하세요.

## 화면 전환

모델 그룹과 세부 설정은 접고 펼칠 수 있습니다. 질문이 바뀔 때는 이동 방향에 맞춰 짧게 전환합니다. 드롭다운은 [사용자 지정 select](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Customizable_select)를 지원하는 브라우저에서 열고 닫을 때 애니메이션을 표시하고, 나머지 브라우저에서는 기본 선택 메뉴를 사용합니다. 기기의 동작 줄이기 설정을 따릅니다.

## 언어 설정

[한국어](https://junyoung1201.github.io/hyperparameter/?lang=ko) · [English](https://junyoung1201.github.io/hyperparameter/?lang=en) · [日本語](https://junyoung1201.github.io/hyperparameter/?lang=ja) · [简体中文](https://junyoung1201.github.io/hyperparameter/?lang=zh)

처음 방문하면 브라우저의 선호 언어 목록에서 지원하는 첫 언어를 사용합니다. 언어를 찾지 못하면 한국어로 표시합니다. 링크의 `?lang=` 값이 가장 우선이며, 지구본에서 직접 고른 언어는 이 브라우저에 저장됩니다. ‘브라우저 언어’를 선택하면 저장된 언어가 지워집니다.

1. [번역 파일](data/langs.json)의 `languages` 아래에 새 언어 코드와 해당 언어로 쓴 `name`, 번역한 `messages`를 넣습니다. 예를 들어 프랑스어는 `fr`을 사용합니다. 언어 메뉴와 브라우저 감지에 자동으로 반영됩니다.
2. 중괄호 안의 변수 이름은 유지합니다. 질문과 추천 데이터에서 번역을 참조할 때는 `@model.title`처럼 앞에 `@`를 붙입니다. 번역이 없으면 기본 언어의 해당 항목을 사용합니다.
3. `node --test`로 모든 언어의 번역 키와 변수, 언어에 따른 추천값 일관성을 검사합니다.

## 여러 GPU 사용

한 학습 작업에 실제로 참여하는 카드만 한 장씩 추가합니다. [PyTorch 데이터 병렬 학습(DDP)](https://docs.pytorch.org/tutorials/intermediate/ddp_tutorial.html)처럼 GPU마다 모델 사본을 올리고 GPU당 배치 크기가 같다고 가정합니다. RTX 5080 16GB와 RTX 5060 Ti 16GB는 16GB 기준으로 계산하며, 24GB와 12GB의 조합은 12GB 기준으로 계산합니다. [FSDP](https://docs.pytorch.org/tutorials/intermediate/FSDP_tutorial.html)처럼 모델을 분할하는 방식은 별도 메모리 추정이 필요합니다.

[유효 배치 크기](https://huggingface.co/docs/transformers/main_classes/trainer)는 GPU당 배치 크기 × GPU 수 × 그래디언트 누적 횟수입니다. 데이터 규모별 목표 배치를 GPU 수로 나누어 가까운 정수로 맞추되 GPU마다 최소 한 장씩 처리합니다. 실제 유효 배치 크기로 스텝 수와 에포크를 다시 계산합니다.

## 추천 기준

| 모델 | 참고한 LoRA 학습 예제 |
| --- | --- |
| Z-Image Base | [Musubi Tuner](https://github.com/kohya-ss/musubi-tuner/blob/main/docs/zimage.md) |
| Krea 2 Raw | [Diffusers DreamBooth](https://github.com/huggingface/diffusers/blob/main/examples/dreambooth/README_krea2.md) |
| Anima Base | [sd-scripts](https://github.com/kohya-ss/sd-scripts/blob/main/docs/anima_train_network.md) |
| FLUX.1 Dev | [sd-scripts](https://github.com/kohya-ss/sd-scripts/blob/main/docs/flux_train_network.md) |
| FLUX.2 Klein Base 4B | [Musubi Tuner](https://github.com/kohya-ss/musubi-tuner/blob/main/docs/flux_2.md) |
| SDXL 1.0 Base | [sd-scripts](https://github.com/kohya-ss/sd-scripts/blob/main/docs/sdxl_train_network.md) |
| Illustrious XL | [v0.1 모델 설명](https://huggingface.co/OnomaAIResearch/Illustrious-xl-early-release-v0)과 [SDXL 학습 예제](https://github.com/kohya-ss/sd-scripts/blob/main/docs/sdxl_train_network.md)를 바탕으로 조정 |
| Qwen-Image | [Musubi Tuner](https://github.com/kohya-ss/musubi-tuner/blob/main/docs/qwen_image.md)의 기본 텍스트 이미지 생성 모델 |

목적별 보정 계수와 VRAM별 배치 및 해상도, 데이터 규모별 학습량은 이 사이트의 추정치입니다. 실제 GPU에서 검증한 성능 수치나 메모리 보장값은 아닙니다.

1. 이미지 수에 맞춰 `exposureCurve`에서 총 이미지 처리량을 선형 보간하고 목적별 `exposureScale`을 곱합니다. 최소 한 번은 전체 데이터를 볼 수 있게 합니다.
2. 총 처리량을 유효 배치 크기로 나눠 올림한 값이 옵티마이저 스텝 수입니다. 실제 배치를 줄이면 그만큼 그래디언트 누적 횟수를 늘립니다.
3. 해상도는 원본 크기 구간과 VRAM별 기준 중 낮은 쪽을 사용합니다. 에포크는 반복 설정 1을 기준으로 추정하므로 마지막 배치와 버킷 구성에 따라 달라질 수 있습니다.

## 리소스

[Pretendard Variable](https://github.com/orioncactus/pretendard)은 [SIL Open Font License 1.1](assets/Pretendard-LICENSE.txt)에 따라 배포합니다. [기존 선택지](assets/models.webp)와 [추가 선택지](assets/families.webp)의 이미지는 내장 이미지 생성 도구로 만든 예시 일러스트로 각 모델의 출력 비교용이 아닙니다.

<details>
<summary>선택지 이미지 생성 프롬프트</summary>

Create a single edge-to-edge, ultra-wide 3:1 triptych artwork to use as a three-cell thumbnail sprite on a minimalist Korean design website. Three equal square panels in a horizontal row, vertical cuts exactly at one third and two thirds. The panels touch each other with NO separators, margins, borders, frames, lettering, graphic overlay, rounded corners, or watermarks. Each square must be a gorgeous standalone image with a single centered subject and bold clear silhouette, legible at tiny size.
LEFT SQUARE: cinematic, photoreal 35mm fashion portrait, head and shoulders full frame, striking adult Korean woman looking back over her shoulder, windswept glossy dark bob, natural warm sun-kissed skin, white top, soft blue sky and sunlit sea bokeh, gentle light, warm rim highlights. Face centered in left square and prominent.
MIDDLE SQUARE: dreamlike high-end editorial nature photograph of a beautiful orange-red Iceland poppy, translucent vivid vermilion petals with yellow stamens and gracefully curved green stem, against a simple warm pale peach background, soft directional sunlight. One iconic flower fills the square, flower head tilted slightly in side view, centered in middle square. Luscious color and fine real texture, no text.
RIGHT SQUARE: beautifully drawn Japanese anime film still, close portrait of an original young adult female sky explorer with windblown silvery lavender hair, blue eyes, navy collar, three-quarter profile facing left in soft sunlight against saturated azure blue sky and bright clouds. Intricate clean linework and expressive fine cel shading. Face centered within right square. Whole composition must be one very wide image of three equally wide panels. No typography.

</details>

<details>
<summary>FLUX, Stable Diffusion, Qwen-Image 선택지 이미지 생성 프롬프트</summary>

Create a single ultra-wide 3:1 triptych artwork as a three-cell thumbnail sprite for a Korean image model selection UI. Three equal square panels in one horizontal row, each square full bleed, touching the next with vertical cuts exactly at one third and two thirds. NO borders, gaps, frames, rounded corners or watermarks. Each square must be a striking standalone image, bold, vivid, readable as a tiny app thumbnail.
LEFT SQUARE: Cinematic photoreal automotive editorial photograph of a glossy cherry red 1970s retro-futurist sports coupe at a dramatic front three-quarter angle. Low slung, beautiful round lights, no logos. Windy pale sandstone desert sunlit hills, blue sky. Large clean silhouette of a red car fills most of the square.
MIDDLE SQUARE: a gorgeous painterly fantasy matte painting, an iconic soaring, slender ivory castle with high spires on a green mountain ridge in the Alps, towering pink and peach clouds and violet mountains behind it at magical golden sunset. Centered castle fills the middle square, high contrast, lush atmospheric depth.
RIGHT SQUARE: well-designed bold contemporary screenprinted citrus poster, one large bright yellow lemon with short dark green leaf over a flat rich teal background, slightly angled, with the word "LEMON" in very large bold cream-colored condensed sans serif across the top. Clean 1960s graphic design. Lemon fills most of its own square. No other type or lettering anywhere on the triptych. Each panel distinctly different, do not merge. The entire artwork is three times as wide as its height.

</details>
