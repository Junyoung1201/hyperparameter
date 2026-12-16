# LoRA 학습 설정 도우미

[사이트 열기](https://junyoung1201.github.io/hyperparameter/)

모델, 학습 목적, 이미지 수, GPU 메모리와 원본 해상도에 맞춰 첫 실험에 쓸 LoRA 설정을 제안합니다. 답변은 브라우저 메모리에서만 처리합니다. 단일 NVIDIA GPU와 bf16 지원 환경을 가정합니다.

## 실행과 배포

저장소 루트에서 `python3 -m http.server 8000`을 실행한 뒤 [로컬 페이지](http://localhost:8000/)를 엽니다. Node.js 24에서 `node --test`로 데이터와 계산 규칙을 검사할 수 있습니다. 별도 빌드 없이 GitHub Pages가 `main`의 루트를 배포합니다.

## 질문과 모델 편집

- [질문 목록](data/questions.json)의 배열 순서가 화면 순서입니다. 고유한 `id`, `title`, `type`을 지정하세요. `choice`와 `select`는 `options`에 선택지를 넣고, `number`에는 범위와 단위, 빠른 입력값을 지정합니다. 선택지의 `tip`은 결과에 자동으로 표시됩니다.
- 모델은 [학습 데이터](data/training.json)의 `models`에 추가합니다. 각 모델에 학습 도구와 출처, 목적별 `profiles`, VRAM별 `memory`를 지정합니다. 새 목적을 추가하면 모든 모델의 `profiles`에도 같은 ID를 추가하세요. `image`는 선택 사항입니다.
- `memory`와 `dataset.batches`는 `from` 오름차순으로 작성합니다. 실제 배치 크기는 유효 배치 크기를 나누어떨어지게 설정하세요. 새로운 질문이 계산식 자체를 바꾸는 경우 [추천 함수](recommend.js)도 수정하세요.

## 추천 기준

[Z-Image용 Musubi Tuner](https://github.com/kohya-ss/musubi-tuner/blob/main/docs/zimage.md), [Krea 2용 Diffusers](https://github.com/huggingface/diffusers/blob/main/examples/dreambooth/README_krea2.md), [Anima용 sd-scripts](https://github.com/kohya-ss/sd-scripts/blob/main/docs/anima_train_network.md)의 LoRA 학습 예제를 참고했습니다.

목적별 보정 계수와 VRAM별 배치 및 해상도, 데이터 규모별 학습량은 이 사이트의 추정치입니다. 실제 GPU에서 검증한 성능 수치나 메모리 보장값은 아닙니다.

1. 이미지 수에 맞춰 `exposureCurve`에서 총 이미지 처리량을 선형 보간하고 목적별 `exposureScale`을 곱합니다. 최소 한 번은 전체 데이터를 볼 수 있게 합니다.
2. 총 처리량을 유효 배치 크기로 나눠 올림한 값이 옵티마이저 스텝 수입니다. 실제 배치를 줄이면 그만큼 그래디언트 누적 횟수를 늘립니다.
3. 해상도는 원본 크기 구간과 VRAM별 기준 중 낮은 쪽을 사용합니다. 에포크는 반복 설정 1을 기준으로 추정하므로 마지막 배치와 버킷 구성에 따라 달라질 수 있습니다.

## 리소스

[Pretendard Variable](https://github.com/orioncactus/pretendard)은 [SIL Open Font License 1.1](assets/Pretendard-LICENSE.txt)에 따라 배포합니다. [선택지 이미지](assets/models.webp)는 내장 이미지 생성 도구로 만든 예시 일러스트로 각 모델의 출력 비교용이 아닙니다.

<details>
<summary>선택지 이미지 생성 프롬프트</summary>

Create a single edge-to-edge, ultra-wide 3:1 triptych artwork to use as a three-cell thumbnail sprite on a minimalist Korean design website. Three equal square panels in a horizontal row, vertical cuts exactly at one third and two thirds. The panels touch each other with NO separators, margins, borders, frames, lettering, graphic overlay, rounded corners, or watermarks. Each square must be a gorgeous standalone image with a single centered subject and bold clear silhouette, legible at tiny size.
LEFT SQUARE: cinematic, photoreal 35mm fashion portrait, head and shoulders full frame, striking adult Korean woman looking back over her shoulder, windswept glossy dark bob, natural warm sun-kissed skin, white top, soft blue sky and sunlit sea bokeh, gentle light, warm rim highlights. Face centered in left square and prominent.
MIDDLE SQUARE: dreamlike high-end editorial nature photograph of a beautiful orange-red Iceland poppy, translucent vivid vermilion petals with yellow stamens and gracefully curved green stem, against a simple warm pale peach background, soft directional sunlight. One iconic flower fills the square, flower head tilted slightly in side view, centered in middle square. Luscious color and fine real texture, no text.
RIGHT SQUARE: beautifully drawn Japanese anime film still, close portrait of an original young adult female sky explorer with windblown silvery lavender hair, blue eyes, navy collar, three-quarter profile facing left in soft sunlight against saturated azure blue sky and bright clouds. Intricate clean linework and expressive fine cel shading. Face centered within right square. Whole composition must be one very wide image of three equally wide panels. No typography.

</details>
